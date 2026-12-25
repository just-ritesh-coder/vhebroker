const mongoose = require('mongoose');
const { Load, Broker, Party, LRParty, LRBroker } = require('../models');
const { activeEwayFilter } = require('../utils/ewayBill');
const { MAX_LOAD_POINT_LENGTH, normalizeLoadPoints } = require('../utils/loadPoints');
const { normalizeEwayBills } = require('../utils/ewayBills');
const { normalizePartySnapshots, loadPartySnapshots, mirrorPartySnapshots } = require('../utils/loadParties');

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

function parseCorrectionDate(value, field, errors) {
  if (value === null || value === '') return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = parseIndiaDate(value);
    if (!date) errors[field] = 'Must be a valid date';
    return date;
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) {
    errors[field] = 'Must be a valid date and time';
    return null;
  }
  const date = new Date(value);
  const calendar = value.slice(0, 19);
  const [datePart, timePart] = calendar.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute, second = 0] = timePart.split(':').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (Number.isNaN(date.getTime()) || check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) errors[field] = 'Must be a valid date and time';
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

function isValidLoadDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function indiaCalendarDate(value) {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values.year}-${values.month}-${values.day}`;
}

function resolveCorrectionTimestamp(value, currentValue, field) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return parseCorrectionDate(value, field, {});
  const midnight = parseIndiaDate(value);
  if (!midnight) return null;
  if (currentValue) {
    const current = new Date(currentValue);
    if (indiaCalendarDate(current) === value) return current;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit',
      fractionalSecondDigits: 3, hourCycle: 'h23',
    }).formatToParts(current);
    const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
    const millisAfterMidnight = (((Number(values.hour) * 60 + Number(values.minute)) * 60 + Number(values.second)) * 1000) + Number(values.fractionalSecond || 0);
    return new Date(midnight.getTime() + millisAfterMidnight);
  }
  return field === 'unloadedAt' ? new Date(midnight.getTime() + 24 * 60 * 60 * 1000 - 1) : midnight;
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
  if (body.ewayBills !== undefined) {
    const normalized = normalizeEwayBills(body.ewayBills);
    if (normalized.error) errors.ewayBills = normalized.error;
  } else if (!partial && (body.ewayBillNumber !== undefined || body.ewayBillExpiresAt !== undefined)) {
    const normalized = normalizeEwayBills([{ number: typeof body.ewayBillNumber === 'string' ? body.ewayBillNumber : '', expiryDate: body.ewayBillExpiresAt }]);
    if (normalized.error) errors.ewayBills = normalized.error;
  }
  if (body.ewayBillNumber !== undefined && typeof body.ewayBillNumber !== 'string') errors.ewayBillNumber = 'E-Way Bill number must be text';
  for (const [plural, singular] of [['loadingPoints', 'loadingPoint'], ['unloadingPoints', 'unloadingPoint']]) {
    if (body[plural] !== undefined) {
      const normalized = normalizeLoadPoints(body[plural]);
      if (normalized.error) errors[plural] = normalized.error;
    }
    if (body[singular] !== undefined) {
      if (typeof body[singular] !== 'string') errors[singular] = `${singular} must be text`;
      else if (body[singular].trim().length > MAX_LOAD_POINT_LENGTH) errors[singular] = `${singular} must be ${MAX_LOAD_POINT_LENGTH} characters or fewer`;
    }
  }
  if ((!partial || body.loadDate !== undefined) && !isValidLoadDate(body.loadDate)) errors.loadDate = 'Must be a valid date';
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
  for (const field of ['loadedAt', 'unloadedAt']) if (body[field] !== undefined) parseCorrectionDate(body[field], field, errors);
  for (const role of ['consignor', 'consignee']) {
    const plural = `${role}s`;
    if (body[plural] !== undefined) {
      const normalized = normalizePartySnapshots(body[plural]);
      if (normalized.error) errors[plural] = normalized.error;
    }
    if (body[role] !== undefined) {
      const normalized = normalizePartySnapshots([body[role]]);
      if (normalized.error) errors[role] = normalized.error;
    }
  }
  if (body.lrBroker !== undefined) {
    if (!body.lrBroker || typeof body.lrBroker !== 'object' || Array.isArray(body.lrBroker)) errors.lrBroker = 'LR Broker details must be an object';
    else {
      if (body.lrBroker.name !== undefined && typeof body.lrBroker.name !== 'string') errors.lrBrokerName = 'Broker name must be text';
      if (typeof body.lrBroker.name === 'string' && body.lrBroker.name.trim().length > 200) errors.lrBrokerName = 'Broker name must be 200 characters or fewer';
      if (body.lrBroker.contactNumber !== undefined && typeof body.lrBroker.contactNumber !== 'string') errors.lrBrokerContact = 'Broker contact must be text';
      if (typeof body.lrBroker.contactNumber === 'string' && body.lrBroker.contactNumber.trim().length > 50) errors.lrBrokerContact = 'Broker contact must be 50 characters or fewer';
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
async function resolveParty(value, field, currentSnapshot) {
  if (value === undefined) return undefined;
  const data = value || {};
  let party = null;
  let isCurrentReference = false;
  if (data.party !== undefined && data.party !== null && data.party !== '') {
    if (!mongoose.Types.ObjectId.isValid(data.party)) return { error: `${field}.party is invalid` };
    isCurrentReference = currentSnapshot?.party && String(currentSnapshot.party) === String(data.party);
    party = await Party.findById(data.party).select('_id companyName mobile').lean();
    if (!party) {
      const currentId = currentSnapshot?.party;
      if (!currentId || String(currentId) !== String(data.party)) return { error: `${field}.party was not found` };
      return { value: {
        party: currentId,
        name: typeof data.name === 'string' ? data.name.trim() : currentSnapshot.name || '',
        contactNumber: typeof data.contactNumber === 'string' ? data.contactNumber.trim() : currentSnapshot.contactNumber || '',
      } };
    }
  }
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : isCurrentReference ? currentSnapshot?.name || party?.companyName || '' : party?.companyName || '';
  const contactNumber = typeof data.contactNumber === 'string' ? data.contactNumber.trim() : currentSnapshot?.contactNumber || party?.mobile || '';
  return { value: { party: party?._id || null, name, contactNumber } };
}

async function saveLoadParties(load, created = []) {
  const seen = new Set();
  for (const [plural, singular] of [['consignors', 'consignor'], ['consignees', 'consignee']]) for (const snapshot of loadPartySnapshots(load, plural, singular)) {
    const name = String(snapshot.name || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
    const normalizedName = name.toLocaleLowerCase('en');
    if (!normalizedName || seen.has(normalizedName)) continue;
    seen.add(normalizedName);
    const contactNumber = String(snapshot.contactNumber || '').trim();
    const normalizedContact = contactNumber.replace(/\D/g, '');
    try {
      const result = await LRParty.updateOne(
        { normalizedName },
        { $setOnInsert: { name, contactNumber, normalizedName, normalizedContact } },
        { upsert: true, runValidators: true },
      );
      if (result?.upsertedCount || result?.upsertedId) created.push({ name, normalizedName });
    } catch (error) {
      // A competing request may have inserted the same normalized name after this upsert began.
      if (error.code !== 11000) throw error;
    }
  }
  return created;
}

async function saveLoadBroker(load, created = []) {
  const name = String(load.brokerSnapshot?.name || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
  const normalizedName = name.toLocaleLowerCase('en');
  if (!normalizedName) return created;
  const contactNumber = String(load.brokerSnapshot?.mobile || '').trim();
  const normalizedContact = contactNumber.replace(/\D/g, '');
  try {
    const result = await LRBroker.updateOne(
      { normalizedName },
      { $setOnInsert: { name, contactNumber, normalizedName, normalizedContact } },
      { upsert: true, runValidators: true },
    );
    if (result?.upsertedCount || result?.upsertedId) created.push({ name, normalizedName });
  } catch (error) {
    // A concurrent Load may have inserted this normalized name first.
    if (error.code !== 11000) throw error;
  }
  return created;
}

async function resolveBroker(value, currentLoad) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return { value: { broker: null, name: '', companyName: '', mobile: '' } };
  if (!mongoose.Types.ObjectId.isValid(value)) return { error: 'broker is invalid' };
  const broker = await Broker.findById(value).select('_id name companyName mobile').lean();
  const currentId = currentLoad?.broker || currentLoad?.brokerSnapshot?.broker;
  const isCurrentReference = currentId && String(currentId) === String(value);
  const currentSnapshot = currentLoad?.brokerSnapshot || {};
  if (!broker) {
    if (!isCurrentReference) return { error: 'broker was not found' };
    return { value: { broker: currentId, name: currentSnapshot.name || currentSnapshot.companyName || '', companyName: currentSnapshot.companyName || '', mobile: currentSnapshot.mobile || '' } };
  }
  if (isCurrentReference) return { value: {
    broker: broker._id,
    name: currentSnapshot.name || currentSnapshot.companyName || broker.name || broker.companyName || '',
    companyName: currentSnapshot.companyName || broker.companyName || '',
    mobile: currentSnapshot.mobile || broker.mobile || '',
  } };
  return { value: { broker: broker._id, name: broker.name || '', companyName: broker.companyName || '', mobile: broker.mobile || '' } };
}

function buildUpdate(body, resolved, actor, currentLoad = null) {
  const update = {};
  for (const field of ['lrNumber', 'memoNumber', 'from', 'to', 'packageQuantity', 'weight', 'weightUnit', 'loadDate']) if (body[field] !== undefined) update[field] = typeof body[field] === 'string' ? body[field].trim() : body[field];
  if (body.ewayBills !== undefined || body.ewayBillNumber !== undefined || body.ewayBillExpiresAt !== undefined || !currentLoad) {
    const source = body.ewayBills !== undefined ? body.ewayBills : [{
      number: body.ewayBillNumber !== undefined ? body.ewayBillNumber : currentLoad?.ewayBillNumber || '',
      expiryDate: body.ewayBillExpiresAt !== undefined ? body.ewayBillExpiresAt : currentLoad?.ewayBillExpiresAt,
    }];
    const normalized = normalizeEwayBills(source);
    update.ewayBills = normalized.value;
    update.ewayBillNumber = normalized.value[0]?.number || '';
    update.ewayBillExpiresAt = normalized.value[0]?.expiryDate || null;
  }
  for (const [plural, singular] of [['loadingPoints', 'loadingPoint'], ['unloadingPoints', 'unloadingPoint']]) {
    if (body[plural] !== undefined || body[singular] !== undefined) {
      const input = body[plural] !== undefined ? body[plural] : [body[singular]];
      const normalized = normalizeLoadPoints(input);
      update[plural] = normalized.value;
      update[singular] = normalized.value[0] || '';
    }
  }
  if (body.vehicleNumber !== undefined) update.vehicleNumber = normalizeVehicle(body.vehicleNumber);
  if (body.driverMobile !== undefined) update.driverMobile = String(body.driverMobile || '').trim();
  for (const [plural, singular] of [['consignors', 'consignor'], ['consignees', 'consignee']]) if (resolved[plural] !== undefined) {
    update[plural] = resolved[plural];
    update[singular] = mirrorPartySnapshots(resolved[plural]);
  }
  if (resolved.brokerSnapshot !== undefined) update.brokerSnapshot = resolved.brokerSnapshot;
  if (resolved.brokerSnapshot !== undefined) update.broker = resolved.brokerSnapshot.broker || null;
  for (const field of ['loadedAt', 'unloadedAt']) if (body[field] !== undefined) update[field] = body[field] === null || body[field] === '' ? null : parseCorrectionDate(body[field], field, {});
  update.updatedBy = actor.id; update.updatedByAccountType = actor.accountType;
  return update;
}

async function prepare(req, partial = false, currentLoad = null) {
  const body = req.body || {};
  const errors = validateBody(body, partial);
  if (partial && body.ewayBills === undefined && (body.ewayBillNumber !== undefined || body.ewayBillExpiresAt !== undefined)) {
    const normalized = normalizeEwayBills([{
      number: body.ewayBillNumber !== undefined ? body.ewayBillNumber : currentLoad?.ewayBillNumber || '',
      expiryDate: body.ewayBillExpiresAt !== undefined ? body.ewayBillExpiresAt : currentLoad?.ewayBillExpiresAt,
    }]);
    if (normalized.error) errors.ewayBills = normalized.error;
  }
  if (Object.keys(errors).length) return { errors };
  const partyValue = (role) => {
    const value = body[role];
    const legacyDraft = body[`${role}NewParty`];
    if (value?.party || value?.name || !legacyDraft || typeof legacyDraft !== 'object' || Array.isArray(legacyDraft)) return value;
    return { ...value, name: legacyDraft.companyName, contactNumber: legacyDraft.mobile || value?.contactNumber || '' };
  };
  const resolveRole = async (role) => {
    const plural = `${role}s`;
    let values;
    if (body[plural] !== undefined) values = normalizePartySnapshots(body[plural]).value || [];
    else if (body[role] !== undefined) values = normalizePartySnapshots([partyValue(role)]).value || [];
    else return { value: undefined };
    const current = loadPartySnapshots(currentLoad, plural, role);
    const resolved = await Promise.all(values.map((value, index) => {
      const referenced = value.party && current.find((item) => String(item.party || '') === String(value.party));
      return resolveParty(value, `${plural}.${index}`, referenced || current[index]);
    }));
    const failed = resolved.find((item) => item?.error);
    return failed ? failed : { value: resolved.map((item) => item.value) };
  };
  const [consignors, consignees, brokerSnapshot] = await Promise.all([
    resolveRole('consignor'), resolveRole('consignee'),
    body.lrBroker ? Promise.resolve({ value: {
      broker: null,
      name: typeof body.lrBroker.name === 'string' ? body.lrBroker.name.trim() : '',
      companyName: '',
      mobile: typeof body.lrBroker.contactNumber === 'string' ? body.lrBroker.contactNumber.trim() : '',
    } }) : body.customBroker ? Promise.resolve({ value: {
      broker: null,
      name: body.customBroker.name.trim(),
      companyName: typeof body.customBroker.companyName === 'string' ? body.customBroker.companyName.trim() : '',
      mobile: typeof body.customBroker.mobile === 'string' ? body.customBroker.mobile.trim() : '',
    } }) : resolveBroker(body.broker, currentLoad),
  ]);
  const resolved = { consignors: consignors?.value, consignees: consignees?.value, brokerSnapshot: brokerSnapshot?.value };
  for (const item of [consignors, consignees, brokerSnapshot]) if (item?.error) errors.reference = item.error;
  return { errors, resolved };
}

async function createLoad(req, res, next) {
  let createdLoadId = null; let createdLRParties = []; let createdLRBrokers = [];
  try {
    if (['loadedAt', 'unloadedAt', 'status'].some((field) => req.body?.[field] !== undefined)) return error(res, 400, 'New Loads start as Pending Loading. Use the status workflow to record operational dates.');
    const prepared = await prepare(req);
    if (Object.keys(prepared.errors).length) return error(res, 400, 'Validation failed', prepared.errors);
    const lrNumber = req.body.lrNumber.trim();
    if (await Load.exists({ lrNumber })) return error(res, 409, 'A load with this LR number already exists');
    const actor = identity(req);
    const data = buildUpdate(req.body, prepared.resolved, actor);
    for (const [plural, singular] of [['loadingPoints', 'loadingPoint'], ['unloadingPoints', 'unloadingPoint']]) {
      if (data[plural] === undefined) { data[plural] = []; data[singular] = ''; }
    }
    data.status = 'pending_loading'; data.loadedAt = null; data.unloadedAt = null;
    data.createdBy = actor.id; data.createdByAccountType = actor.accountType;
    data.history = [{ event: 'created', newStatus: data.status, user: actor.id, accountType: actor.accountType, displayName: actor.displayName }];
    const load = await Load.create(data);
    createdLoadId = load._id;
    await saveLoadParties(load, createdLRParties);
    if (req.body.lrBroker) await saveLoadBroker(load, createdLRBrokers);
    return res.status(201).json({ success: true, message: 'Load created successfully', data: load });
  } catch (err) {
    if (createdLoadId) {
      try { await Load.deleteOne({ _id: createdLoadId }); }
      catch (rollbackError) { console.error(`[Load Create] Could not roll back Load ${createdLoadId} after LR Party sync failure:`, rollbackError.message); }
    }
    for (const party of createdLRParties) {
      try {
        const stillUsed = await Load.exists({ $or: [{ 'consignor.name': party.name }, { 'consignee.name': party.name }, { 'consignors.name': party.name }, { 'consignees.name': party.name }] });
        if (!stillUsed) await LRParty.deleteOne({ normalizedName: party.normalizedName });
      } catch (rollbackError) { console.error(`[Load Create] Could not roll back request-created LR Party ${party.normalizedName}:`, rollbackError.message); }
    }
    for (const broker of createdLRBrokers) {
      try {
        const stillUsed = await Load.exists({ 'brokerSnapshot.name': broker.name });
        if (!stillUsed) await LRBroker.deleteOne({ normalizedName: broker.normalizedName });
      } catch (rollbackError) { console.error(`[Load Create] Could not roll back request-created LR Broker ${broker.normalizedName}:`, rollbackError.message); }
    }
    return next(err);
  }
}

function listQuery(req, now = new Date()) {
  const q = {};
  const text = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (text) { const r = new RegExp(escapeRegex(text), 'i'); q.$or = [{ lrNumber: r }, { memoNumber: r }, { from: r }, { to: r }, { vehicleNumber: r }, { ewayBillNumber: r }, { 'ewayBills.number': r }, { loadingPoints: r }, { unloadingPoints: r }, { loadingPoint: r }, { unloadingPoint: r }, { 'consignor.name': r }, { 'consignee.name': r }, { 'consignors.name': r }, { 'consignees.name': r }, { 'brokerSnapshot.name': r }, { 'brokerSnapshot.companyName': r }]; }
  for (const field of ['from', 'to', 'vehicleNumber', 'ewayBillNumber']) if (req.query[field]) q[field] = new RegExp(`^${escapeRegex(String(req.query[field]).trim())}$`, 'i');
  if (req.query.status === 'active') q.status = { $ne: 'completed' };
  else if (req.query.status) q.status = String(req.query.status);
  if (req.query.broker && mongoose.Types.ObjectId.isValid(req.query.broker)) q['brokerSnapshot.broker'] = req.query.broker;
  const requestedStatus = q.status;
  const ewayFilter = activeEwayFilter(req.query.ewayStatus, now);
  if (ewayFilter) {
    if (requestedStatus && requestedStatus !== 'active' && typeof requestedStatus !== 'object') {
      q.$and = [...(q.$and || []), { status: requestedStatus }, ewayFilter];
      delete q.status;
    } else q.$and = [...(q.$and || []), ewayFilter];
  }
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
    const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId.trim() : '';
    if (req.body?.requestId !== undefined && !/^[\w-]{8,100}$/.test(requestId)) return error(res, 400, 'Remark request ID is invalid');

    const actor = {
      id: req.identity.id,
      accountType: req.identity.accountType,
      displayName: req.identity.name || req.identity.username || '',
    };
    const remark = {
      ...(requestId ? { requestId } : {}),
      text,
      createdAt: new Date(),
      createdBy: actor.id,
      displayName: actor.displayName,
      accountType: actor.accountType,
    };
    const filter = { _id: req.params.id };
    if (requestId) filter['remarks.requestId'] = { $ne: requestId };
    const load = await Load.findOneAndUpdate(
      filter,
      { $push: { remarks: { $each: [remark], $sort: { createdAt: 1 } } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!load && requestId) {
      const existing = await Load.findOne({ _id: req.params.id, 'remarks.requestId': requestId });
      if (existing) {
        const previous = (existing.remarks || []).find((item) => item.requestId === requestId);
        if (previous && previous.text !== text) return error(res, 409, 'Remark request ID was already used for different text');
        return res.status(200).json({ success: true, message: 'Load remark was already added', data: existing });
      }
    }
    if (!load) return error(res, 404, 'Load not found');
    return res.status(201).json({ success: true, message: 'Load remark added successfully', data: load });
  } catch (err) { return next(err); }
}
async function updateLoad(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return error(res, 400, 'Invalid load ID format');
    if (req.body?.status !== undefined) return error(res, 400, 'Use the Load status workflow to change status');
    const current = await Load.findById(req.params.id);
    if (!current) return error(res, 404, 'Load not found');
    const prepared = await prepare(req, true, current);
    if (Object.keys(prepared.errors).length) return error(res, 400, 'Validation failed', prepared.errors);
    if (req.body.lrNumber && await Load.exists({ lrNumber: req.body.lrNumber.trim(), _id: { $ne: req.params.id } })) return error(res, 409, 'A load with this LR number already exists');
    const actor = identity(req);
    const changes = buildUpdate(req.body, prepared.resolved, actor, current);
    for (const field of ['loadedAt', 'unloadedAt']) if (req.body[field] !== undefined) changes[field] = req.body[field] === null || req.body[field] === '' ? null : resolveCorrectionTimestamp(req.body[field], current[field], field);
    const nextLoadedAt = changes.loadedAt === undefined ? current.loadedAt : changes.loadedAt;
    const nextUnloadedAt = changes.unloadedAt === undefined ? current.unloadedAt : changes.unloadedAt;
    const nextStatus = changes.status || current.status;
    if (nextLoadedAt && nextUnloadedAt && new Date(nextLoadedAt) > new Date(nextUnloadedAt)) return error(res, 400, 'Loading Date cannot be later than Delivery Date');
    if (changes.loadedAt === null && (nextUnloadedAt || ['loaded', 'in_transit', 'completed'].includes(nextStatus))) return error(res, 400, 'Loading Date is required for this Load');
    if (changes.unloadedAt === null && nextStatus === 'completed') return error(res, 400, 'Completed loads require an unload time');
    const history = [...(current.history || [])];
    const dateCorrections = [];
    for (const [field, event] of [['loadedAt', 'Loading Date Updated'], ['unloadedAt', 'Delivery Date Updated']]) {
      if (changes[field] !== undefined && (current[field] ? new Date(current[field]).getTime() : null) !== (changes[field] ? new Date(changes[field]).getTime() : null)) {
        dateCorrections.push({ event, previousValue: current[field] || null, newValue: changes[field], at: new Date(), user: actor.id, accountType: actor.accountType, displayName: actor.displayName });
      }
    }
    if (dateCorrections.length) history.push(...dateCorrections);
    if (!dateCorrections.length || Object.keys(changes).some((field) => !['loadedAt', 'unloadedAt', 'updatedBy', 'updatedByAccountType'].includes(field))) history.push({ event: 'edited', previousStatus: current.status, newStatus: nextStatus, user: actor.id, accountType: actor.accountType, displayName: actor.displayName });
    changes.history = history;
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
    const unloadedAt = requestedStatus === 'completed' ? new Date() : current.unloadedAt;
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
async function deleteLoad(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return error(res, 400, 'Invalid load ID format');
    const current = await Load.findById(req.params.id).select('+podDocuments.objectKey');
    if (!current) return error(res, 404, 'Load not found');
    if (Array.isArray(current.podDocuments) && current.podDocuments.length > 0) return error(res, 409, 'This Load cannot be deleted while POD documents are attached. Delete the POD documents first.');
    const deleted = await Load.findOneAndDelete({ _id: req.params.id, $or: [{ podDocuments: { $exists: false } }, { podDocuments: { $size: 0 } }] });
    if (!deleted) return error(res, 409, 'Load changed during deletion. Refresh and try again.');
    return res.json({ success: true, message: 'Load permanently deleted' });
  } catch (err) { return next(err); }
}
async function getStats(req, res, next) { try { const now = new Date(); const [total, grouped, loadedToday, ewayExpiringSoon, ewayExpiresToday, ewayExpired] = await Promise.all([Load.countDocuments(), Load.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]), Load.countDocuments({ loadedAt: { $gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()) } }), Load.countDocuments(activeEwayFilter('expiringSoon', now)), Load.countDocuments(activeEwayFilter('expiresToday', now)), Load.countDocuments(activeEwayFilter('expired', now))]); const counts = Object.fromEntries(grouped.map((item) => [item._id, item.count])); return res.json({ success: true, data: { total, pendingLoading: counts.pending_loading || 0, loaded: counts.loaded || 0, inTransit: counts.in_transit || 0, completed: counts.completed || 0, loadedToday, ewayExpiringSoon, ewayExpiresToday, ewayExpired } }); } catch (err) { return next(err); } }

module.exports = { createLoad, listLoads, listQuery, getLoad, addLoadRemark, updateLoad, updateStatus, markDelivered, deleteLoad, getStats, validateBody, parseDeliveryDateTime, parseIndiaDate, parseDeliveryDate };
