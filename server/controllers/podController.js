const crypto = require('crypto');
const mongoose = require('mongoose');
const { Load } = require('../models');
const storage = require('../services/r2Storage');

const MAX_POD_BYTES = 5 * 1024 * 1024;
const TYPES = new Map([
  ['application/pdf', { extension: 'pdf', magic: (b) => b.subarray(0, 5).toString() === '%PDF-' }],
  ['image/jpeg', { extension: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff }],
  ['image/png', { extension: 'png', magic: (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
]);
function fail(res, status, message) { return res.status(status).json({ success: false, error: { message, statusCode: status } }); }
function safeFilename(value) {
  return String(value || '').replace(/\\/g, '/').split('/').pop().replace(/[\u0000-\u001f\u007f]/g, '').replace(/[^\p{L}\p{N}._ ()-]/gu, '_').replace(/^\.+/, '').trim().slice(0, 150) || 'pod';
}
function publicLoad(load) {
  const result = load.toObject ? load.toObject() : { ...load };
  result.podDocuments = (result.podDocuments || []).map(({ objectKey, ...item }) => item);
  return result;
}
function validId(value) { return mongoose.Types.ObjectId.isValid(value); }
function storageError(res) { return fail(res, 503, 'POD storage is temporarily unavailable. Please try again later.'); }
function identity(req) { return { id: req.identity.id, accountType: req.identity.accountType, displayName: req.identity.name || req.identity.username || req.identity.email || '' }; }
async function upload(req, res) {
  if (!validId(req.params.id)) return fail(res, 404, 'Load not found.');
  const { filename, contentType, contentBase64 } = req.body || {};
  if (typeof contentBase64 !== 'string' || !contentBase64 || contentBase64.length > Math.ceil(MAX_POD_BYTES * 4 / 3) + 8) return fail(res, 400, 'POD file must be between 1 byte and 5 MB.');
  const encoded = contentBase64.replace(/^data:[^,]*;base64,/i, '');
  if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || /=/.test(encoded.slice(0, -2))) return fail(res, 400, 'POD file encoding is invalid.');
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.length || bytes.length > MAX_POD_BYTES) return fail(res, 400, 'POD file must be between 1 byte and 5 MB.');
  const type = TYPES.get(contentType);
  if (!type || !type.magic(bytes)) return fail(res, 400, 'Only valid PDF, JPG, JPEG, and PNG files are supported.');
  const suppliedExtension = String(filename || '').split(/[\\/]/).pop().split('.').pop().toLowerCase();
  if (!['pdf', 'jpg', 'jpeg', 'png'].includes(suppliedExtension) || (contentType === 'application/pdf' && suppliedExtension !== 'pdf') || (contentType === 'image/png' && suppliedExtension !== 'png') || (contentType === 'image/jpeg' && !['jpg', 'jpeg'].includes(suppliedExtension))) return fail(res, 400, 'POD filename extension does not match its file type.');
  const load = await Load.findById(req.params.id);
  if (!load) return fail(res, 404, 'Load not found.');
  if (load.status !== 'completed') return fail(res, 409, 'POD documents can only be uploaded to Delivered loads.');
  const actor = identity(req); const id = crypto.randomUUID(); const cleanName = safeFilename(filename);
  const objectKey = `pods/${load._id}/${id}-${cleanName}`;
  try { await storage.putObject(objectKey, bytes, contentType); } catch { return storageError(res); }
  const pod = { id, objectKey, originalFilename: cleanName, contentType, size: bytes.length, uploadedAt: new Date(), uploadedBy: actor.id, accountType: actor.accountType, displayName: actor.displayName };
  try {
    const result = await Load.updateOne({ _id: load._id, status: 'completed' }, { $push: { podDocuments: pod, history: { event: 'pod_uploaded', user: actor.id, accountType: actor.accountType, displayName: actor.displayName, at: pod.uploadedAt, podId: id, podFilename: cleanName } } });
    if (!result.matchedCount) { await storage.deleteObject(objectKey).catch(() => {}); return fail(res, 409, 'Load is no longer Delivered.'); }
    const { objectKey: _privateKey, ...publicPod } = pod;
    return res.status(201).json({ success: true, data: publicPod });
  } catch {
    await storage.deleteObject(objectKey).catch(() => {});
    return fail(res, 500, 'POD details could not be saved. The uploaded file was cleaned up where possible.');
  }
}
async function content(req, res) {
  if (!validId(req.params.id)) return fail(res, 404, 'POD document not found.');
  const load = await Load.findById(req.params.id).select('+podDocuments.objectKey').lean();
  const pod = load?.podDocuments?.find((item) => item.id === req.params.podId);
  if (!pod) return fail(res, 404, 'POD document not found.');
  try {
    const bytes = await storage.getObject(pod.objectKey);
    return res.json({ success: true, data: { filename: pod.originalFilename, contentType: pod.contentType, contentBase64: bytes.toString('base64') } });
  } catch { return storageError(res); }
}
async function remove(req, res) {
  if (req.identity.accountType !== 'admin') return fail(res, 403, 'Only Admins can delete POD documents.');
  if (!validId(req.params.id)) return fail(res, 404, 'POD document not found.');
  const load = await Load.findById(req.params.id).select('+podDocuments.objectKey');
  const pod = load?.podDocuments?.find((item) => item.id === req.params.podId);
  if (!pod) return fail(res, 404, 'POD document not found.');
  const deletingToken = crypto.randomUUID();
  try {
    const locked = await Load.updateOne({ _id: load._id, podDocuments: { $elemMatch: { id: pod.id, deletingToken: { $exists: false } } } }, { $set: { 'podDocuments.$.deletingToken': deletingToken } });
    if (!locked.matchedCount) return fail(res, 409, 'POD document is already being deleted.');
  } catch { return fail(res, 500, 'POD document could not be prepared for deletion.'); }
  let bytes;
  try { bytes = await storage.getObject(pod.objectKey); await storage.deleteObject(pod.objectKey); }
  catch {
    await Load.updateOne({ _id: load._id, 'podDocuments.id': pod.id, 'podDocuments.deletingToken': deletingToken }, { $unset: { 'podDocuments.$.deletingToken': 1 } }).catch(() => {});
    return storageError(res);
  }
  const actor = identity(req);
  try {
    const deleted = await Load.updateOne({ _id: load._id, 'podDocuments.id': pod.id, 'podDocuments.deletingToken': deletingToken }, { $pull: { podDocuments: { id: pod.id } }, $push: { history: { event: 'pod_deleted', user: actor.id, accountType: actor.accountType, displayName: actor.displayName, at: new Date(), podId: pod.id, podFilename: pod.originalFilename } } });
    if (!deleted.matchedCount) throw new Error('POD metadata changed during deletion.');
    return res.json({ success: true, message: 'POD document deleted.' });
  } catch {
    await storage.putObject(pod.objectKey, bytes, pod.contentType).catch(() => {});
    await Load.updateOne({ _id: load._id, 'podDocuments.id': pod.id, 'podDocuments.deletingToken': deletingToken }, { $unset: { 'podDocuments.$.deletingToken': 1 } }).catch(() => {});
    return fail(res, 500, 'POD details could not be deleted. The file was restored where possible.');
  }
}
module.exports = { MAX_POD_BYTES, safeFilename, upload, content, remove, publicLoad };
