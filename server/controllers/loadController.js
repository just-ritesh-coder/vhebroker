const mongoose = require('mongoose');
const { Load, Broker, Party } = require('../models');
const { ewayExpiryFilter } = require('../utils/ewayBill');
const { validatePartyInput, partyPayload, findPartyDuplicates } = require('./partyController');
const partyDuplicateUtils = import('../../shared/partyDuplicate.mjs');

const STATUSES = ['pending_loading', 'loaded', 'in_transit', 'completed'];
const VEHICLE_RE = /^[A-Za-z0-9][A-Za-z0-9 .-]{1,19}$/;
const MOBILE_RE = /^[6-9]\d{9}$/;
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function error(res, statusCode, message, details) {
  return res.status(statusCode).json({ success: false, error: { message, statusCode, ...(details ? { details } : {}) } });
}

function parseDate(value, field, errors) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) errors[field] = 'Must be a valid date';
  return date;
}

function parseIndiaDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const utc = Date.UTC(year, month - 1, day);
  const calendar = new Date(utc);
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null;
  return new Date(utc - (5 * 60 + 30) * 60 * 1000);
}

function parseDeliveryDate(body = {}, now = new Date()) {
  if (body.deliveryDate === undefined || body.deliveryDate === '') return new Date(now);
  const dateAtMidnight = parseIndiaDate(body.deliveryDate);
  if (!dateAtMidnight) return null;
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const localTime = Object.fromEntries(timeParts.map(({ type, value }) => [type, value]));
  const [year, month, day] = body.deliveryDate.split('-').map(Number);
  const localTimestamp = Date.UTC(year, month - 1, day, Number(localTime.hour), Number(localTime.minute), Number(localTime.second));
  return new Date(localTimestamp - (5 * 60 + 30) * 60 * 1000);
}

function parseDeliveryDateTime(body = {}) {
  if (body.deliveryDate !== undefined || body.deliveryTime !== undefined) {
    if (typeof body.deliveryDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.deliveryDate) || typeof body.deliveryTime !== 'string' || !/^\d{2}:\d{2}$/.test(body.deliveryTime)) return null;
    const [year, month, day] = body.deliveryDate.split('-').map(Number);
    const [hour, minute] = body.deliveryTime.split(':').map(Number);
    const localDate = new Date(Date.UTC(year, month - 1, day, hour, minute));
    if (localDate.getUTCFullYear() !== year || localDate.getUTCMonth() !== month - 1 || localDate.getUTCDate() !== day || hour > 23 || minute > 59) return null;
    // Delivery date/time entered by users is India time (UTC+05:30).
    return new Date(localDate.getTime() - (5 * 60 + 30) * 60 * 1000);
  }
  const value = body.unloadedAt ?? body.deliveredAt;
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText = '0', , , offsetHourText = '0', offsetMinuteText = '0'] = match;
  const [year, month, day, hour, minute, second, offsetHour, offsetMinute] = [yearText, monthText, dayText, hourText, minuteText, secondText, offsetHourText, offsetMinuteText].map(Number);
  const calendar = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59 || offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function validateBody(body = {}, partial = false) {
  const errors = {};
  const required = ['lrNumber', 'from', 'to'];
  for (const field of required) if (!partial || body[field] !== undefined) {
    if (typeof body[field] !== 'string' || !body[field].trim()) errors[field] = `${field} is required`;
  }
  if (body.memoNumber !== undefined && typeof body.memoNumber !== 'string') errors.memoNumber = 'memoNumber must be text';
  if (body.loadDate !== undefined && body.loadDate !== '' && !parseIndiaDate(body.loadDate)) errors.loadDate = 'Must be a valid date';
  for (const field of ['packageQuantity', 'weight']) if (body[field] !== undefined && body[field] !== null && (typeof body[field] !== 'number' || !Number.isFinite(body[field]) || body[field] < 0)) errors[field] = `${field} must be a non-negative number`;
  if (body.weightUnit !== undefined && !['KG', 'MT'].includes(body.weightUnit)) errors.weightUnit = 'Weight unit must be KG or MT';
  if (body.status !== undefined && !STATUSES.includes(body.status)) errors.status = 'Invalid load status';
  if (body.vehicleNumber !== undefined && body.vehicleNumber !== '' && !VEHICLE_RE.test(String(body.vehicleNumber).trim())) errors.vehicleNumber = 'Vehicle number is invalid';
  if (body.driverMobile !== undefined && body.driverMobile !== '' && !MOBILE_RE.test(String(body.driverMobile).trim())) errors.driverMobile = 'Please enter a valid 10-digit Indian mobile number';
  for (const field of ['ewayBillExpiresAt', 'loadedAt', 'unloadedAt']) parseDate(body[field], field, errors);
  const loadedAt = parseDate(body.loadedAt, 'loadedAt', {});
  const unloadedAt = parseDate(body.unloadedAt, 'unloadedAt', {});
  if (loadedAt && unloadedAt && unloadedAt < loadedAt) errors.unloadedAt = 'Unload time cannot be earlier than load time';
  if (body.status === 'completed' && !unloadedAt) errors.unloadedAt = 'Completed loads require an unload time';
  for (const field of ['consignor', 'consignee']) if (body[field] !== undefined && (typeof body[field] !== 'object' || body[field] === null)) errors[field] = `${field} must be an object`;
  for (const role of ['consignor', 'consignee']) {
    const draftField = `${role}NewParty`;
    if (body[draftField] !== undefined) {
      if (!body[draftField] || typeof body[draftField] !== 'object' || Array.isArray(body[draftField])) errors[draftField] = 'New Party details must be an object';
      else Object.assign(errors, Object.fromEntries(Object.entries(validatePartyInput(body[draftField])).map(([key, value]) => [`${draftField}.${key}`, value])));
      if (body[role]?.party) errors[draftField] = `Choose an existing ${role} or provide a new Party draft, not both`;
    }
  }
  if (body.customBroker !== undefined) {
    const customBroker = body.customBroker;
    if (!customBroker || typeof customBroker !== 'object' || Array.isArray(customBroker)) errors.customBroker = 'Custom Broker details must be an object';
    else {
      if (typeof customBroker.name !== 'string' || !customBroker.name.trim()) errors.customBrokerName = 'Broker name is required';
      else if (customBroker.name.trim().length > 200) errors.customBrokerName = 'Broker name must be 200 characters or fewer';
      for (const field of ['companyName', 'mobile']) {
        if (customBroker[field] !== undefined && customBroker[field] !== null && typeof customBroker[field] !== 'string') errors[`customBroker${field === 'companyName' ? 'CompanyName' : 'Mobile'}`] = 'Must be text';
      }
      if (typeof customBroker.companyName === 'string' && customBroker.companyName.trim().length > 200) errors.customBrokerCompanyName = 'Company name must be 200 characters or fewer';
      if (typeof customBroker.mobile === 'string' && customBroker.mobile.trim().length > 50) errors.customBrokerMobile = 'Broker contact must be 50 characters or fewer';
    }
    if (body.broker !== undefined && body.broker !== null && body.broker !== '') errors.customBroker = 'Select an existing Broker or provide custom Broker details, not both';
  }
  return errors;
}

function identity(req) { return { id: req.identity.id, accountType: req.identity.accountType, displayName: req.identity.name || req.identity.username || req.identity.email || '' }; }
function normalizeVehicle(value) { return String(value || '').trim().toUpperCase().replace(/\s+/g, ' '); }
function loadPartyDraftPayload(draft = {}) {
  const allowed = ['companyName', 'contactPerson', 'email', 'mobile', 'gstin', 'address', 'city', 'state', 'notes'];
  return partyPayload(Object.fromEntries(allowed.filter((key) => Object.prototype.hasOwnProperty.call(draft, key)).map((key) => [key, draft[key]])));
}

async function resolveParty(value, field, currentSnapshot) {
  if (value === undefined) return undefined;
  const data = value || {};
  let party = null;
  if (data.party !== undefined && data.party !== null && data.party !== '') {
    if (!mongoose.Types.ObjectId.isValid(data.party)) return { error: `${field}.party is invalid` };
    party = await Party.findById(data.party).select('_id companyName').lean();
    if (!party) {
      const currentId = currentSnapshot?.party;
      if (!currentId || String(currentId) !== String(data.party)) return { error: `${field}.party was not found` };
      return { value: { party: currentId, name: currentSnapshot.name || '' } };
    }
  }
  const name = party?.companyName || (typeof data.name === 'string' ? data.name.trim() : '');
  return { value: { party: party?._id || null, name } };
}

async function resolveBroker(value, currentLoad) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return { value: { broker: null, name: '', companyName: '', mobile: '' } };
  if (!mongoose.Types.ObjectId.isValid(value)) return { error: 'broker is invalid' };
  const broker = await Broker.findById(value).select('_id name companyName mobile').lean();
  if (!broker) {
    const currentId = currentLoad?.broker || currentLoad?.brokerSnapshot?.broker;
    if (!currentId || String(currentId) !== String(value)) return { error: 'broker was not found' };
    const snapshot = currentLoad.brokerSnapshot || {};
    return { value: { broker: currentId, name: snapshot.name || '', companyName: snapshot.companyName || '', mobile: snapshot.mobile || '' } };
  }
  return { value: { broker: broker._id, name: broker.name || '', companyName: broker.companyName || '', mobile: broker.mobile || '' } };
}

function buildUpdate(body, resolved, actor) {
  const update = {};
  for (const field of ['lrNumber', 'memoNumber', 'from', 'to', 'packageQuantity', 'weight', 'weightUnit', 'loadingPoint', 'unloadingPoint', 'ewayBillNumber', 'ewayBillExpiresAt', 'status']) if (body[field] !== undefined) update[field] = typeof body[field] === 'string' ? body[field].trim() : body[field];
  if (body.vehicleNumber !== undefined) update.vehicleNumber = normalizeVehicle(body.vehicleNumber);
  if (body.driverMobile !== undefined) update.driverMobile = String(body.driverMobile || '').trim();
  if (resolved.consignor !== undefined) update.consignor = resolved.consignor;
  if (resolved.consignee !== undefined) update.consignee = resolved.consignee;
  if (resolved.brokerSnapshot !== undefined) update.brokerSnapshot = resolved.brokerSnapshot;
  if (resolved.brokerSnapshot !== undefined) update.broker = resolved.brokerSnapshot.broker || null;
  update.updatedBy = actor.id; update.updatedByAccountType = actor.accountType;
  return update;
}

async function prepare(req, partial = false, currentLoad = null) {
  const body = req.body || {};
  const errors = validateBody(body, partial);
  if (Object.keys(errors).length) return { errors };
  const [consignor, consignee, brokerSnapshot] = await Promise.all([
    resolveParty(body.consignor, 'consignor', currentLoad?.consignor), resolveParty(body.consignee, 'consignee', currentLoad?.consignee),
    body.customBroker ? Promise.resolve({ value: {
      broker: null,
      name: body.customBroker.name.trim(),
      companyName: typeof body.customBroker.companyName === 'string' ? body.customBroker.companyName.trim() : '',
      mobile: typeof body.customBroker.mobile === 'string' ? body.customBroker.mobile.trim() : '',
    } }) : resolveBroker(body.broker, currentLoad),
  ]);
  const resolved = { consignor: consignor?.value, consignee: consignee?.value, brokerSnapshot: brokerSnapshot?.value };
  for (const item of [consignor, consignee, brokerSnapshot]) if (item?.error) errors.reference = item.error;
  return { errors, resolved };
}

async function createLoad(req, res, next) {
  const createdPartyIds = [];
  const rollbackCreatedParties = async () => {
    for (const id of createdPartyIds.reverse()) {
      try { await Party.deleteOne({ _id: id }); }
      catch (rollbackError) { console.error(`[Load Create] Could not roll back request-created Party ${id}:`, rollbackError.message); }
    }
  };
  try {
    const prepared = await prepare(req);
    if (Object.keys(prepared.errors).length) return error(res, 400, 'Validation failed', prepared.errors);
    const lrNumber = req.body.lrNumber.trim();
    if (await Load.exists({ lrNumber })) return error(res, 409, 'A load with this LR number already exists');
    const resolutions = {};
    for (const role of ['consignor', 'consignee']) {
      const draft = req.body[`${role}NewParty`];
      if (!draft) continue;
      const utils = await partyDuplicateUtils;
      const match = await findPartyDuplicates({ companyName: draft.companyName, mobile: draft.mobile, gstin: draft.gstin }, utils);
      if (match.classification === 'exact_gstin' || match.classification === 'exact_mobile') {
        const candidate = match.candidates[0];
        const party = await Party.findById(candidate.id).select('_id companyName').lean();
        if (!party) { await rollbackCreatedParties(); return conflict(res, role, match, 'The matching Party changed during Load creation. Check again.'); }
        prepared.resolved[role] = { party: party._id, name: party.companyName || '' };
        resolutions[role] = 'reused';
        continue;
      }
      if (match.classification !== 'none') { await rollbackCreatedParties(); return conflict(res, role, match); }
      const party = await Party.create(loadPartyDraftPayload(draft));
      createdPartyIds.push(party._id);
      prepared.resolved[role] = { party: party._id, name: party.companyName || '' };
      resolutions[role] = 'created';
    }
    const actor = identity(req);
    const data = buildUpdate(req.body, prepared.resolved, actor);
    if (req.body.loadDate) data.loadedAt = parseIndiaDate(req.body.loadDate);
    else if (req.body.loadedAt !== undefined) data.loadedAt = parseDate(req.body.loadedAt, 'loadedAt', {});
    if (req.body.unloadedAt !== undefined) data.unloadedAt = parseDate(req.body.unloadedAt, 'unloadedAt', {});
    if (req.body.status === undefined) data.status = data.unloadedAt ? 'completed' : data.loadedAt ? 'loaded' : 'pending_loading';
    data.createdBy = actor.id; data.createdByAccountType = actor.accountType;
    data.history = [{ event: 'created', newStatus: data.status, user: actor.id, accountType: actor.accountType, displayName: actor.displayName }];
    const load = await Load.create(data);
    return res.status(201).json({ success: true, message: 'Load created successfully', data: load, ...(Object.keys(resolutions).length ? { partyResolutions: resolutions } : {}) });
  } catch (err) { await rollbackCreatedParties(); return next(err); }
}

function conflict(res, role, match, message = 'An existing or possible duplicate Party needs review before this Load can be saved.') {
  return res.status(409).json({ success: false, error: { message, statusCode: 409, details: { code: 'PARTY_DUPLICATE_CONFLICT', role, matchType: match.classification, candidates: match.candidates } } });
}

function listQuery(req, now = new Date()) {
  const q = {};
  const text = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (text) { const r = new RegExp(escapeRegex(text), 'i'); q.$or = [{ lrNumber: r }, { memoNumber: r }, { from: r }, { to: r }, { vehicleNumber: r }, { ewayBillNumber: r }, { 'consignor.name': r }, { 'consignee.name': r }, { 'brokerSnapshot.name': r }, { 'brokerSnapshot.companyName': r }]; }
  for (const field of ['from', 'to', 'vehicleNumber', 'ewayBillNumber']) if (req.query[field]) q[field] = new RegExp(`^${escapeRegex(String(req.query[field]).trim())}$`, 'i');
  if (req.query.status === 'active') q.status = { $ne: 'completed' };
  else if (req.query.status) q.status = String(req.query.status);
  if (req.query.broker && mongoose.Types.ObjectId.isValid(req.query.broker)) q['brokerSnapshot.broker'] = req.query.broker;
  const ewayFilter = ewayExpiryFilter(req.query.ewayStatus, now);
  if (ewayFilter) Object.assign(q, ewayFilter);
  const fromDate = req.query.fromDate ? new Date(req.query.fromDate) : null; const toDate = req.query.toDate ? new Date(req.query.toDate) : null;
  if (fromDate && !Number.isNaN(fromDate.getTime())) q.createdAt = { $gte: fromDate };
  if (toDate && !Number.isNaN(toDate.getTime())) q.createdAt = { ...(q.createdAt || {}), $lte: toDate };
  return q;
}

async function listLoads(req, res, next) { try { const page = Math.max(1, parseInt(req.query.page, 10) || 1); const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20)); const query = listQuery(req); const [results, total] = await Promise.all([Load.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), Load.countDocuments(query)]); return res.json({ success: true, data: { results, total, page, pages: Math.ceil(total / limit) || 1, limit } }); } catch (err) { return next(err); } }
async function getLoad(req, res, next) { try { if (!mongoose.Types.ObjectId.isValid(req.params.id)) return error(res, 400, 'Invalid load ID format'); const load = await Load.findById(req.params.id).lean(); if (!load) return error(res, 404, 'Load not found'); load.remarks = Array.isArray(load.remarks) ? load.remarks.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)) : []; return res.json({ success: true, data: load }); } catch (err) { return next(err); } }

async function addLoadRemark(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return error(res, 400, 'Invalid load ID format');
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) return error(res, 400, 'Remark text is required');
    if (text.length > 1500) return error(res, 400, 'Remark must be 1500 characters or fewer');

    const actor = {
      id: req.identity.id,
      accountType: req.identity.accountType,
      displayName: req.identity.name || req.identity.username || '',
    };
    const remark = {
      text,
      createdAt: new Date(),
      createdBy: actor.id,
      displayName: actor.displayName,
      accountType: actor.accountType,
    };
    const load = await Load.findOneAndUpdate(
      { _id: req.params.id },
      { $push: { remarks: { $each: [remark], $sort: { createdAt: 1 } } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!load) return error(res, 404, 'Load not found');
    return res.status(201).json({ success: true, message: 'Load remark added successfully', data: load });
  } catch (err) { return next(err); }
}
async function updateLoad(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return error(res, 400, 'Invalid load ID format');
    const current = await Load.findById(req.params.id);
    if (!current) return error(res, 404, 'Load not found');
    const prepared = await prepare(req, true, current);
    if (Object.keys(prepared.errors).length) return error(res, 400, 'Validation failed', prepared.errors);
    if (req.body.lrNumber && await Load.exists({ lrNumber: req.body.lrNumber.trim(), _id: { $ne: req.params.id } })) return error(res, 409, 'A load with this LR number already exists');
    const actor = identity(req);
    const changes = buildUpdate(req.body, prepared.resolved, actor);
    changes.history = [...(current.history || []), { event: 'edited', previousStatus: current.status, newStatus: changes.status || current.status, user: actor.id, accountType: actor.accountType, displayName: actor.displayName }];
    const load = await Load.findByIdAndUpdate(req.params.id, changes, { returnDocument: 'after', runValidators: true });
    return res.json({ success: true, message: 'Load updated successfully', data: load });
  } catch (err) { return next(err); }
}
async function transitionStatus(req, res, next, requestedStatus) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return error(res, 400, 'Invalid load ID format');
    const current = await Load.findById(req.params.id);
    if (!current) return error(res, 404, 'Load not found');
    const allowed = { pending_loading: 'loaded', loaded: 'in_transit', in_transit: 'completed' };
    if (allowed[current.status] !== requestedStatus) return error(res, 409, `Cannot change status from ${current.status} to ${requestedStatus}`);

    const loadedAt = requestedStatus === 'loaded' ? new Date() : current.loadedAt;
    const unloadedAt = requestedStatus === 'completed' ? parseDeliveryDate(req.body) : current.unloadedAt;
    if (requestedStatus === 'loaded' && (!loadedAt || Number.isNaN(new Date(loadedAt).getTime()))) return error(res, 400, 'Unable to record the Load date');
    if (requestedStatus === 'completed' && (!current.loadedAt || Number.isNaN(new Date(current.loadedAt).getTime()) || !unloadedAt)) return error(res, 400, 'A valid Delivery Date is required');
    if (requestedStatus === 'completed' && unloadedAt < new Date(current.loadedAt)) return error(res, 400, 'Delivery Date cannot be earlier than Load Date');

    const actor = identity(req);
    const event = requestedStatus === 'loaded' ? 'marked_loaded' : requestedStatus === 'in_transit' ? 'marked_in_transit' : 'completed';
    const historyEvent = { event, previousStatus: current.status, newStatus: requestedStatus, user: actor.id, accountType: actor.accountType, displayName: actor.displayName };
    if (requestedStatus === 'completed') historyEvent.at = unloadedAt;
    const update = { status: requestedStatus, updatedBy: actor.id, updatedByAccountType: actor.accountType, history: [...(current.history || []), historyEvent] };
    if (requestedStatus === 'loaded') update.loadedAt = loadedAt;
    if (requestedStatus === 'completed') update.unloadedAt = unloadedAt;
    const load = await Load.findOneAndUpdate({ _id: req.params.id, status: current.status }, update, { returnDocument: 'after', runValidators: true });
    if (!load) return error(res, 409, 'Load status changed. Refresh and try again.');
    const message = requestedStatus === 'completed' ? 'Load marked as delivered successfully' : requestedStatus === 'in_transit' ? 'Load marked as in transit successfully' : 'Load marked as loaded successfully';
    return res.json({ success: true, message, data: load });
  } catch (err) { return next(err); }
}

async function updateStatus(req, res, next) {
  const nextStatus = req.body?.status;
  if (!STATUSES.includes(nextStatus)) return error(res, 400, 'Invalid load status');
  return transitionStatus(req, res, next, nextStatus);
}

async function markDelivered(req, res, next) {
  return transitionStatus(req, res, next, 'completed');
}
async function getStats(req, res, next) { try { const now = new Date(); const [total, grouped, loadedToday, ewayExpiringSoon, ewayExpiresToday, ewayExpired] = await Promise.all([Load.countDocuments(), Load.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]), Load.countDocuments({ loadedAt: { $gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()) } }), Load.countDocuments(ewayExpiryFilter('expiringSoon', now)), Load.countDocuments(ewayExpiryFilter('expiresToday', now)), Load.countDocuments(ewayExpiryFilter('expired', now))]); const counts = Object.fromEntries(grouped.map((item) => [item._id, item.count])); return res.json({ success: true, data: { total, pendingLoading: counts.pending_loading || 0, loaded: counts.loaded || 0, inTransit: counts.in_transit || 0, completed: counts.completed || 0, loadedToday, ewayExpiringSoon, ewayExpiresToday, ewayExpired } }); } catch (err) { return next(err); } }

module.exports = { createLoad, listLoads, listQuery, getLoad, addLoadRemark, updateLoad, updateStatus, markDelivered, getStats, validateBody, parseDeliveryDateTime, parseIndiaDate, parseDeliveryDate };
