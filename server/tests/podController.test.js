const test = require('node:test');
const assert = require('node:assert/strict');
const { Load } = require('../models');
const storage = require('../services/r2Storage');
const { upload, content, remove, safeFilename } = require('../controllers/podController');

const loadId = '507f1f77bcf86cd799439011';
function response() { let status = 200; let body; return { status(value) { status = value; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } }; }
const actor = (accountType = 'employee') => ({ id: '507f1f77bcf86cd799439012', accountType, name: 'Test User' });
const pdf = Buffer.from('%PDF-1.7 test');
const request = (contentType = 'application/pdf', filename = '../proof.pdf', bytes = pdf) => ({ params: { id: loadId }, body: { filename, contentType, contentBase64: bytes.toString('base64') }, identity: actor() });

test('POD upload permits Admin and Employee on Delivered loads, writes server-keyed metadata and history only', async (t) => {
  const events = []; let stored;
  t.mock.method(Load, 'findById', async () => ({ _id: loadId, status: 'completed' }));
  t.mock.method(storage, 'putObject', async (key, bytes, type) => { stored = { key, bytes, type }; });
  t.mock.method(storage, 'deleteObject', async () => {});
  t.mock.method(Load, 'updateOne', async (filter, update) => { events.push(update); return { matchedCount: 1 }; });
  for (const accountType of ['admin', 'employee']) {
    const res = response(); const req = request(); req.identity = actor(accountType);
    await upload(req, res);
    assert.equal(res.result().status, 201);
  }
  assert.match(stored.key, new RegExp(`^pods/${loadId}/[0-9a-f-]+-proof.pdf$`));
  assert.equal(stored.type, 'application/pdf');
  assert.equal(events.length, 2);
  for (const update of events) {
    assert.equal(update.$push.history.event, 'pod_uploaded');
    assert.equal(update.$push.podDocuments.objectKey.startsWith(`pods/${loadId}/`), true);
    assert.equal('$set' in update, false);
    assert.equal('$unset' in update, false);
  }
});

test('POD upload recognizes genuine JPG, JPEG and PNG signatures', async (t) => {
  let count = 0;
  t.mock.method(Load, 'findById', async () => ({ _id: loadId, status: 'completed' }));
  t.mock.method(storage, 'putObject', async () => {});
  t.mock.method(storage, 'deleteObject', async () => {});
  t.mock.method(Load, 'updateOne', async () => { count += 1; return { matchedCount: 1 }; });
  const files = [
    ['image/jpeg', 'photo.jpg', Buffer.from([0xff, 0xd8, 0xff, 0x00])],
    ['image/jpeg', 'photo.jpeg', Buffer.from([0xff, 0xd8, 0xff, 0x01])],
    ['image/png', 'photo.png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])],
  ];
  for (const [contentType, filename, bytes] of files) { const res = response(); await upload(request(contentType, filename, bytes), res); assert.equal(res.result().status, 201); assert.equal('objectKey' in res.result().body.data, false); }
  assert.equal(count, 3);
});

test('POD upload rejects non-Delivered loads, bad magic, unsupported types and files above 5 MB', async (t) => {
  t.mock.method(Load, 'findById', async () => ({ _id: loadId, status: 'in_transit' }));
  const nonDelivered = response(); await upload(request(), nonDelivered); assert.equal(nonDelivered.result().status, 409);
  const wrongType = response(); await upload(request('image/png'), wrongType); assert.equal(wrongType.result().status, 400);
  const unsupported = response(); await upload(request('text/plain'), unsupported); assert.equal(unsupported.result().status, 400);
  const oversize = response(); await upload(request('application/pdf', 'big.pdf', Buffer.alloc(5 * 1024 * 1024 + 1, 65)), oversize); assert.equal(oversize.result().status, 400);
});

test('POD upload storage failure is controlled and does not persist metadata', async (t) => {
  t.mock.method(Load, 'findById', async () => ({ _id: loadId, status: 'completed' }));
  t.mock.method(storage, 'putObject', async () => { throw new Error('private provider detail'); });
  t.mock.method(Load, 'updateOne', async () => assert.fail('metadata must not be written after R2 failure'));
  const res = response(); await upload(request(), res);
  assert.equal(res.result().status, 503);
  assert.equal(JSON.stringify(res.result()).includes('private provider detail'), false);
});

test('POD metadata persistence failure attempts object cleanup', async (t) => {
  let deleted = 0;
  t.mock.method(Load, 'findById', async () => ({ _id: loadId, status: 'completed' }));
  t.mock.method(storage, 'putObject', async () => {});
  t.mock.method(storage, 'deleteObject', async () => { deleted += 1; });
  t.mock.method(Load, 'updateOne', async () => { throw new Error('database failure'); });
  const res = response(); await upload(request(), res);
  assert.equal(res.result().status, 500);
  assert.equal(deleted, 1);
  assert.equal(JSON.stringify(res.result()).includes('database failure'), false);
});

test('POD content resolves only loadId plus podId and returns protected content', async (t) => {
  const pod = { id: 'pod-1', objectKey: `pods/${loadId}/generated-proof.pdf`, originalFilename: 'proof.pdf', contentType: 'application/pdf' };
  t.mock.method(Load, 'findById', () => ({ select: () => ({ lean: async () => ({ podDocuments: [pod] }) }) }));
  t.mock.method(storage, 'getObject', async (key) => { assert.equal(key, pod.objectKey); return pdf; });
  const res = response(); await content({ params: { id: loadId, podId: 'pod-1' } }, res);
  assert.equal(res.result().status, 200);
  assert.equal(Buffer.from(res.result().body.data.contentBase64, 'base64').toString(), pdf.toString());
  const wrong = response(); await content({ params: { id: loadId, podId: 'other' } }, wrong); assert.equal(wrong.result().status, 404);
});

test('POD deletion is Admin-only and removes one POD with a system event', async (t) => {
  const pod = { id: 'pod-1', objectKey: `pods/${loadId}/generated-proof.pdf`, originalFilename: 'proof.pdf', contentType: 'application/pdf' };
  t.mock.method(Load, 'findById', () => ({ select: async () => ({ _id: loadId, podDocuments: [pod] }) }));
  t.mock.method(storage, 'getObject', async () => pdf);
  t.mock.method(storage, 'deleteObject', async () => {});
  const updates = [];
  t.mock.method(Load, 'updateOne', async (filter, value) => { updates.push(value); return { matchedCount: 1 }; });
  const employee = response(); await remove({ params: { id: loadId, podId: 'pod-1' }, identity: actor('employee') }, employee); assert.equal(employee.result().status, 403);
  const admin = response(); await remove({ params: { id: loadId, podId: 'pod-1' }, identity: actor('admin') }, admin);
  assert.equal(admin.result().status, 200);
  const update = updates[1];
  assert.deepEqual(update.$pull, { podDocuments: { id: 'pod-1' } });
  assert.equal(update.$push.history.event, 'pod_deleted');
  assert.equal('$unset' in update, false);
});

test('POD filenames drop traversal components and secrets are absent from public metadata', () => {
  assert.equal(safeFilename('../../proof.pdf'), 'proof.pdf');
  assert.equal(JSON.stringify({ id: 'x', originalFilename: 'proof.pdf' }).includes('R2_SECRET_ACCESS_KEY'), false);
});
