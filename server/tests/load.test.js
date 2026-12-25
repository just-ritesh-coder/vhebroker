const test = require('node:test');
const assert = require('node:assert/strict');
const { Load, Party, Broker, LRParty, LRBroker, Vehicle, EmployeeBrokerUpdateLog, EmployeeBrokerUpdateQuota, ProposalEmailLog } = require('../models');
const { validateBody, listQuery, listLoads, getLoad, addLoadRemark, markDelivered, updateStatus, parseDeliveryDateTime, parseIndiaDate, parseDeliveryDate, createLoad, updateLoad, deleteLoad } = require('../controllers/loadController');
const loadRoutes = require('../routes/loadRoutes');
const { authenticateAny, requireAdmin } = require('../middleware/auth');
const { normalizeLoadPoints } = require('../utils/loadPoints');
const { MAX_EWAY_BILLS, normalizeEwayBills } = require('../utils/ewayBills');

const valid = { lrNumber: 'LR-1001', from: 'Bhiwandi', to: 'Lucknow', loadDate: '2026-12-14', packageQuantity: 10, weight: 2.5, weightUnit: 'MT' };

test('Load accepts fifteen parties per role and rejects sixteen', async () => {
  const { MAX_LOAD_PARTIES } = await import('../../src/utils/loadParties.mjs');
  assert.equal(MAX_LOAD_PARTIES, 15);
  const entries = Array.from({ length: 15 }, (_, i) => ({ party: null, name: `Test Party ${i}`, contactNumber: '' }));
  assert.deepEqual(validateBody({ ...valid, consignors: entries, consignees: entries }), {});
  for (const role of ['consignors', 'consignees']) {
    assert.ok(Object.keys(validateBody({ ...valid, [role]: [...entries, { name: 'Sixteenth' }] })).length);
  }
});

test('accepts a valid load payload', () => assert.deepEqual(validateBody(valid), {}));
test('Load schema defines optional trimmed string memoNumber with no uniqueness requirement', () => {
  const path = Load.schema.path('memoNumber');
  assert.equal(path.instance, 'String');
  assert.equal(path.isRequired, undefined);
  assert.equal(path.options.trim, true);
  assert.equal(path.options.default, '');
  assert.equal(new Load(valid).memoNumber, '');
});
test('Load point schema stores canonical arrays while retaining singular compatibility fields', () => {
  for (const field of ['loadingPoints', 'unloadingPoints']) {
    const path = Load.schema.path(field);
    assert.equal(path.instance, 'Array');
    assert.equal(path.options.default.length, 0);
    assert.ok(path.options.validate);
  }
  assert.equal(new Load(valid).loadingPoint, '');
  assert.equal(new Load(valid).unloadingPoint, '');
  const invalid = new Load({ ...valid, loadingPoints: ['A', 'B', 'C', 'D', 'E', 'F'] });
  assert.ok(invalid.validateSync().errors.loadingPoints);
});
test('Load point API validation trims, ignores blank rows, deduplicates and preserves order', () => {
  assert.deepEqual(normalizeLoadPoints([' Malad ', '', 'Bhiwandi', 'malad', 'Vashi']), { value: ['Malad', 'Bhiwandi', 'Vashi'] });
  assert.deepEqual(validateBody({ ...valid, loadingPoints: [' Malad ', 'Bhiwandi'], unloadingPoints: ['Medak', 'Hyderabad'] }), {});
});
test('Load point API validation rejects malformed arrays, sixth points, non-text and long values', () => {
  assert.ok(validateBody({ ...valid, loadingPoints: 'Malad' }).loadingPoints);
  assert.ok(validateBody({ ...valid, unloadingPoints: ['1', '2', '3', '4', '5', '6'] }).unloadingPoints);
  assert.ok(validateBody({ ...valid, loadingPoints: ['Malad', 5] }).loadingPoints);
  assert.ok(validateBody({ ...valid, unloadingPoints: ['x'.repeat(201)] }).unloadingPoints);
  assert.ok(validateBody({ ...valid, loadingPoint: 5 }).loadingPoint);
});
test('E-Way Bill schema stores ordered string-number/date pairs and keeps singular fields', () => {
  assert.equal(Load.schema.path('ewayBills').instance, 'Array');
  assert.ok(Load.schema.path('ewayBills').options.validate);
  const bill = Load.schema.path('ewayBills').schema;
  assert.equal(bill.path('number').instance, 'String');
  assert.equal(bill.path('expiryDate').instance, 'Date');
  assert.equal(new Load(valid).ewayBillNumber, '');
  assert.equal(new Load(valid).ewayBillExpiresAt, null);
  assert.equal(MAX_EWAY_BILLS, 10);
});
test('E-Way API normalization trims numbers, preserves order and ignores blank rows', () => {
  const result = normalizeEwayBills([
    { number: ' 001234567890 ', expiryDate: '2026-12-24' },
    { number: '', expiryDate: '' },
    { number: '987654321098', expiryDate: '2026-12-26' },
  ]);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.value.map((item) => item.number), ['001234567890', '987654321098']);
  assert.deepEqual(result.value.map((item) => item.expiryDate.toISOString()), ['2026-12-24T18:29:59.999Z', '2026-12-26T18:29:59.999Z']);
});
test('E-Way API rejects malformed arrays, 11 bills, incomplete pairs, duplicates, invalid dates and number coercion', () => {
  assert.ok(normalizeEwayBills('not-array').error);
  assert.ok(normalizeEwayBills(Array.from({ length: 11 }, (_, index) => ({ number: String(index), expiryDate: '2026-12-24' }))).error);
  assert.ok(normalizeEwayBills([{ number: '123', expiryDate: '' }]).error);
  assert.ok(normalizeEwayBills([{ number: '', expiryDate: '2026-12-24' }]).error);
  assert.ok(normalizeEwayBills([{ number: '00123', expiryDate: '2026-12-24' }, { number: ' 00123 ', expiryDate: '2026-12-25' }]).error);
  assert.ok(normalizeEwayBills([{ number: 123, expiryDate: '2026-12-24' }]).error);
  assert.ok(normalizeEwayBills([{ number: '123', expiryDate: '2026-02-30' }]).error);
  assert.ok(normalizeEwayBills([{ number: '123', expiryDate: '2026-12-24', extra: true }]).error);
  assert.ok(validateBody({ ...valid, ewayBills: [{ number: '123', expiryDate: '2026-12-24' }] }).ewayBills === undefined);
  assert.ok(validateBody({ ...valid, ewayBills: [{ number: '123', expiryDate: '' }] }).ewayBills);
});
test('Load remark schema accepts an optional stable retry request ID for legacy compatibility', () => {
  const path = Load.schema.path('remarks').schema.path('requestId');
  assert.equal(path.instance, 'String');
  assert.equal(path.options.default, '');
  assert.equal(path.options.maxlength, 100);
});
test('memoNumber is optional and accepts arbitrary custom notation', () => {
  for (const memoNumber of ['MEMO-001', 'VHE/26-27/145', '1458', 'BWD-CHN-22', 'A/55/2026']) {
    assert.deepEqual(validateBody({ ...valid, memoNumber }), {});
  }
  assert.deepEqual(validateBody(valid), {});
  assert.ok(validateBody({ ...valid, memoNumber: 145 }).memoNumber);
});
test('requires LR number and route', () => {
  const errors = validateBody({});
  assert.ok(errors.lrNumber); assert.ok(errors.from); assert.ok(errors.to);
});
test('rejects negative quantities and weight', () => {
  const errors = validateBody({ ...valid, packageQuantity: -1, weight: -2 });
  assert.ok(errors.packageQuantity); assert.ok(errors.weight);
});
test('rejects invalid weight unit and status', () => {
  const errors = validateBody({ ...valid, weightUnit: 'TON', status: 'cancelled' });
  assert.ok(errors.weightUnit); assert.ok(errors.status);
});
test('rejects unload time before load time', () => {
  const errors = validateBody({ ...valid, loadedAt: '2026-01-02T10:00:00Z', unloadedAt: '2026-01-02T09:00:00Z' });
  assert.equal(errors.unloadedAt, 'Unload time cannot be earlier than load time');
});
test('requires unload time for completed loads', () => {
  const errors = validateBody({ ...valid, status: 'completed' });
  assert.equal(errors.unloadedAt, 'Completed loads require an unload time');
});
test('rejects malformed vehicle and driver mobile', () => {
  const errors = validateBody({ ...valid, vehicleNumber: '!', driverMobile: '123' });
  assert.ok(errors.vehicleNumber); assert.ok(errors.driverMobile);
});
test('allows manual consignor and consignee names', () => {
  assert.deepEqual(validateBody({ ...valid, consignor: { name: 'Sender' }, consignee: { name: 'Receiver' } }), {});
});

test('Load create trims and persists custom memoNumber, and accepts a missing memoNumber', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  let persisted;
  t.mock.method(Load, 'create', async (data) => { persisted = data; return { ...data, _id: loadId }; });
  const req = { body: { ...valid, memoNumber: '  VHE/26-27/145  ' }, identity: { id: loadId, accountType: 'admin' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(persisted.memoNumber, 'VHE/26-27/145');
  assert.equal(persisted.loadDate, '2026-12-14');
  assert.equal('createdAt' in persisted, false);

  const withoutMemo = response();
  await createLoad({ body: valid, identity: { id: loadId, accountType: 'admin' } }, withoutMemo, (error) => { throw error; });
  assert.equal(withoutMemo.result().status, 201);
  assert.equal('memoNumber' in persisted, false);
});

test('New Load creation rejects missing business date and manual lifecycle dates or statuses', async (t) => {
  let writes = 0;
  t.mock.method(Load, 'create', async () => { writes += 1; return {}; });
  for (const body of [{ ...valid, loadDate: undefined }, { ...valid, loadDate: '2026-02-30' }, { ...valid, loadedAt: '2026-12-14T11:00:00Z' }, { ...valid, unloadedAt: '2026-12-14T11:00:00Z' }, { ...valid, status: 'loaded' }]) {
    const res = response();
    await createLoad({ body, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
    assert.equal(res.result().status, 400);
  }
  assert.equal(writes, 0);
});

test('Load Date is validated and persisted as a date-only value without UTC conversion', async (t) => {
  assert.equal(parseIndiaDate('2026-12-14').toISOString(), '2026-12-13T18:30:00.000Z');
  assert.equal(parseIndiaDate('2026-02-30'), null);
  assert.equal(validateBody({ ...valid, loadDate: '2026-02-30' }).loadDate, 'Must be a valid date');
  t.mock.method(Load, 'exists', async () => false);
  let persisted;
  t.mock.method(Load, 'create', async (data) => { persisted = data; return { ...data, _id: loadId }; });
  const res = response();
  await createLoad({ body: { ...valid, loadedAt: undefined, unloadedAt: undefined, status: undefined }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(persisted.loadDate, '2026-12-14');
  assert.equal(persisted.loadedAt, null);
  assert.equal(persisted.unloadedAt, null);
});

test('Load creation stores local party name/contact snapshots and syncs only LRParty', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  let loadInput; const synced = [];
  t.mock.method(Load, 'create', async (input) => { loadInput = input; return { ...input, _id: loadId }; });
  t.mock.method(LRParty, 'updateOne', async (filter, update, options) => { synced.push({ filter, update, options }); return { upsertedCount: 1 }; });
  t.mock.method(Party, 'create', async () => assert.fail('New Load must not write to main Party'));
  t.mock.method(ProposalEmailLog, 'create', async () => assert.fail('LRParty/Load creation must not create proposal history'));
  const req = { body: { ...valid, consignor: { name: ' New Sender ', contactNumber: '9876543210' }, consignee: { name: 'Receiver', contactNumber: '  ' } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.deepEqual(loadInput.consignor, { party: null, name: 'New Sender', contactNumber: '9876543210' });
  assert.equal(loadInput.status, 'pending_loading');
  assert.equal(loadInput.loadedAt, null);
  assert.equal(loadInput.unloadedAt, null);
  assert.deepEqual(loadInput.consignee, { party: null, name: 'Receiver', contactNumber: '' });
  assert.equal(synced.length, 2);
  assert.equal(synced[0].filter.normalizedName, 'new sender');
  assert.equal(synced[0].update.$setOnInsert.normalizedContact, '9876543210');
  assert.equal('partyResolutions' in res.result().body, false);
});

test('Load creation stores ordered plural points and mirrors the first value to legacy fields', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  let persisted;
  t.mock.method(Load, 'create', async (input) => { persisted = input; return { ...input, _id: loadId }; });
  const responseValue = response();
  await createLoad({ body: { ...valid, loadingPoints: [' Malad ', 'Bhiwandi'], unloadingPoints: ['Medak', '', 'Hyderabad'] }, identity: { id: loadId, accountType: 'employee' } }, responseValue, (error) => { throw error; });
  assert.equal(responseValue.result().status, 201);
  assert.deepEqual(persisted.loadingPoints, ['Malad', 'Bhiwandi']);
  assert.deepEqual(persisted.unloadingPoints, ['Medak', 'Hyderabad']);
  assert.equal(persisted.loadingPoint, 'Malad');
  assert.equal(persisted.unloadingPoint, 'Medak');
  assert.equal(persisted.status, 'pending_loading');
  assert.equal(persisted.loadedAt, null);
});

test('Load create and Admin edit persist multiple parties and mirror the first legacy snapshot', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  let persisted;
  t.mock.method(Load, 'create', async (input) => { persisted = input; return { ...input, _id: loadId }; });
  t.mock.method(LRParty, 'updateOne', async () => ({ upsertedCount: 1 }));
  const createResponse = response();
  await createLoad({ body: { ...valid,
    consignors: [{ name: 'Sender One', contactNumber: '111' }, {}, { name: 'Sender Two', contactNumber: '222' }],
    consignees: [{ name: 'Receiver One' }, { name: 'Receiver Two' }],
  }, identity: { id: loadId, accountType: 'employee' } }, createResponse, (error) => { throw error; });
  assert.equal(createResponse.result().status, 201);
  assert.deepEqual(persisted.consignors.map((party) => party.name), ['Sender One', 'Sender Two']);
  assert.deepEqual(persisted.consignees.map((party) => party.name), ['Receiver One', 'Receiver Two']);
  assert.deepEqual(persisted.consignor, persisted.consignors[0]);
  assert.deepEqual(persisted.consignee, persisted.consignees[0]);

  const current = { _id: loadId, status: 'pending_loading', history: [], consignor: {}, consignee: {}, consignors: [], consignees: [] };
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const editResponse = response();
  await updateLoad({ params: { id: loadId }, body: { consignors: [{ name: 'Edited A' }, { name: 'Edited B' }], consignees: [{ name: 'Edited C' }, { name: 'Edited D' }] }, identity: { id: loadId, accountType: 'admin' } }, editResponse, (error) => { throw error; });
  assert.equal(editResponse.result().status, 200);
  assert.deepEqual(changes.consignors.map((party) => party.name), ['Edited A', 'Edited B']);
  assert.deepEqual(changes.consignees.map((party) => party.name), ['Edited C', 'Edited D']);
  assert.deepEqual(changes.consignor, changes.consignors[0]);
  assert.deepEqual(changes.consignee, changes.consignees[0]);
});

test('Load creation stores ordered E-Way Bill pairs and mirrors the first bill to legacy fields', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  let persisted;
  t.mock.method(Load, 'create', async (input) => { persisted = input; return { ...input, _id: loadId }; });
  const res = response();
  await createLoad({ body: { ...valid, ewayBills: [{ number: ' 001234567890 ', expiryDate: '2026-12-24' }, { number: '987654321098', expiryDate: '2026-12-26' }] }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.deepEqual(persisted.ewayBills.map((bill) => bill.number), ['001234567890', '987654321098']);
  assert.equal(typeof persisted.ewayBills[0].number, 'string');
  assert.equal(persisted.ewayBillNumber, '001234567890');
  assert.equal(persisted.ewayBillExpiresAt.toISOString(), '2026-12-24T18:29:59.999Z');
});

test('legacy E-Way update can add a second bill and remains synchronized from the first array item', async (t) => {
  const legacyExpiry = new Date('2026-12-24T18:29:59.999Z');
  const current = { _id: loadId, status: 'pending_loading', loadedAt: null, unloadedAt: null, ewayBillNumber: '001234567890', ewayBillExpiresAt: legacyExpiry, history: [] };
  let changes;
  t.mock.method(Load, 'findById', async () => current);
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { ewayBills: [{ number: '001234567890', expiryDate: legacyExpiry }, { number: '987654321098', expiryDate: '2026-12-26' }] }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.deepEqual(changes.ewayBills.map((bill) => bill.number), ['001234567890', '987654321098']);
  assert.equal(changes.ewayBillNumber, '001234567890');
  assert.equal(changes.ewayBillExpiresAt.toISOString(), legacyExpiry.toISOString());
  assert.equal(changes.status, undefined);
  assert.equal(changes.loadedAt, undefined);
  assert.equal(changes.unloadedAt, undefined);
});

test('unrelated Edit Load saves omit E-Way data and preserve status and operational timestamps', async (t) => {
  const current = { _id: loadId, status: 'in_transit', loadedAt: new Date('2026-12-24T02:00:00Z'), unloadedAt: null, ewayBillNumber: '00123', ewayBillExpiresAt: new Date('2026-12-24T18:29:59Z'), ewayBills: [{ number: '00123', expiryDate: new Date('2026-12-24T18:29:59Z') }], history: [] };
  let changes;
  t.mock.method(Load, 'findById', async () => current);
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { from: 'Updated Origin' }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal('ewayBills' in changes, false);
  assert.equal('ewayBillNumber' in changes, false);
  assert.equal('ewayBillExpiresAt' in changes, false);
  assert.equal('status' in changes, false);
  assert.equal('loadedAt' in changes, false);
  assert.equal('unloadedAt' in changes, false);
});

test('legacy singular point edits synchronize to one canonical array point', async (t) => {
  const current = { _id: loadId, status: 'pending_loading', loadedAt: null, unloadedAt: null, history: [], loadingPoint: 'MALAD', unloadingPoint: 'MEDAK' };
  let changes;
  t.mock.method(Load, 'findById', async () => current);
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { loadingPoint: 'Bhiwandi' }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.deepEqual(changes.loadingPoints, ['Bhiwandi']);
  assert.equal(changes.loadingPoint, 'Bhiwandi');
  assert.equal(changes.unloadingPoints, undefined);
  assert.equal(changes.unloadedAt, undefined);
  assert.equal(changes.status, undefined);
});

test('same normalized consignor and consignee reuse one LRParty upsert without touching main Party', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Load, 'create', async (input) => ({ ...input, _id: loadId }));
  const synced = [];
  t.mock.method(LRParty, 'updateOne', async (filter) => { synced.push(filter.normalizedName); return { upsertedCount: 1 }; });
  t.mock.method(Party, 'create', async () => assert.fail('Main Party isolation violated'));
  const res = response();
  await createLoad({ body: { ...valid, consignor: { name: 'ABC Industries', contactNumber: '111' }, consignee: { name: ' abc   INDUSTRIES ', contactNumber: '222' } }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.deepEqual(synced, ['abc industries']);
  assert.equal(res.result().body.data.consignee.contactNumber, '222');
});

test('combined New Load independently syncs Party and Broker directories while storing only local snapshots', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  let persisted; const partyNames = []; const brokerNames = [];
  t.mock.method(Load, 'create', async (input) => { persisted = input; return { ...input, _id: loadId }; });
  t.mock.method(LRParty, 'updateOne', async (filter) => { partyNames.push(filter.normalizedName); return { upsertedCount: 1 }; });
  t.mock.method(LRBroker, 'updateOne', async (filter) => { brokerNames.push(filter.normalizedName); return { upsertedCount: 1 }; });
  for (const [model, method] of [[Party, 'create'], [Party, 'findById'], [Broker, 'create'], [Broker, 'findById'], [Broker, 'findOneAndUpdate'], [EmployeeBrokerUpdateLog, 'create'], [EmployeeBrokerUpdateQuota, 'findOneAndUpdate']]) {
    t.mock.method(model, method, async () => assert.fail(`${model.modelName}.${method} must not be used by LR-directory Load creation`));
  }
  const res = response();
  await createLoad({ body: { ...valid, consignor: { name: 'Same Party', contactNumber: '111' }, consignee: { name: ' same   PARTY ', contactNumber: '222' }, lrBroker: { name: 'Same Party', contactNumber: '333' } }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.deepEqual(partyNames, ['same party']);
  assert.deepEqual(brokerNames, ['same party']);
  assert.equal(persisted.consignor.party, null);
  assert.equal(persisted.consignee.party, null);
  assert.equal(persisted.broker, null);
  assert.deepEqual(persisted.consignor, { party: null, name: 'Same Party', contactNumber: '111' });
  assert.deepEqual(persisted.consignee, { party: null, name: 'same   PARTY', contactNumber: '222' });
  assert.deepEqual(persisted.brokerSnapshot, { broker: null, name: 'Same Party', companyName: '', mobile: '333' });
});

test('existing LRParty is reused without overwriting its master contact; Load keeps corrected local contact', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  let persisted; let upsert;
  t.mock.method(Load, 'create', async (input) => { persisted = input; return { ...input, _id: loadId }; });
  t.mock.method(LRParty, 'updateOne', async (_filter, update) => { upsert = update; return { matchedCount: 1, upsertedCount: 0 }; });
  const res = response();
  await createLoad({ body: { ...valid, consignor: { name: ' ABC   Industries ', contactNumber: '1111111111' } }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(persisted.consignor.name, 'ABC   Industries');
  assert.equal(persisted.consignor.contactNumber, '1111111111');
  assert.equal(upsert.$setOnInsert.contactNumber, '1111111111');
  assert.equal(upsert.$set, undefined);
});

test('Load details return authoritative historical LR name/contact snapshots without reading LRParty', async (t) => {
  const historical = { _id: loadId, consignor: { party: null, name: 'Old Sender', contactNumber: '9876543210' }, consignee: { party: null, name: 'Old Receiver', contactNumber: '9123456789' }, remarks: [] };
  t.mock.method(Load, 'findById', () => ({ lean: async () => historical }));
  t.mock.method(LRParty, 'findById', async () => assert.fail('Load history must not resolve through current LRParty master'));
  const res = response();
  await getLoad({ params: { id: loadId } }, res, (error) => { throw error; });
  assert.equal(res.result().body.data.consignor.contactNumber, '9876543210');
  assert.equal(res.result().body.data.consignee.contactNumber, '9123456789');
});

test('failed Load persistence creates no LRParty', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  const failure = new Error('load write failed');
  t.mock.method(Load, 'create', async () => { throw failure; });
  t.mock.method(LRParty, 'updateOne', async () => assert.fail('Party sync must follow successful Load persistence'));
  const res = response(); let forwarded;
  await createLoad({ body: { ...valid, consignor: { name: 'Orphan Risk', contactNumber: '987' } }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { forwarded = error; });
  assert.equal(forwarded, failure);
});

test('new Load LRBroker snapshot uses only LRBroker and consumes no main Broker, Vehicle, or Employee quota writes', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  let persisted; let lrBrokerUpsert; const quota = { used: 0 }; const mainBrokerRecords = 0; const vehicleRecords = 0; const mutationLogs = 0;
  t.mock.method(Load, 'create', async (input) => { persisted = input; return { ...input, _id: loadId }; });
  t.mock.method(LRBroker, 'updateOne', async (filter, update) => { lrBrokerUpsert = { filter, update }; return { upsertedCount: 1 }; });
  for (const [model, method] of [[Broker, 'create'], [Broker, 'findById'], [Broker, 'findOneAndUpdate'], [Vehicle, 'create'], [Vehicle, 'findOneAndUpdate'], [EmployeeBrokerUpdateLog, 'create'], [EmployeeBrokerUpdateQuota, 'findOneAndUpdate'], [EmployeeBrokerUpdateQuota, 'updateOne']]) {
    t.mock.method(model, method, async () => assert.fail(`${model.modelName}.${method} must not be called by LRBroker Load flow`));
  }
  const res = response();
  await createLoad({ body: { ...valid, lrBroker: { name: '  ABC   Transport ', contactNumber: '9876543210' } }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.deepEqual(persisted.brokerSnapshot, { broker: null, name: 'ABC   Transport', companyName: '', mobile: '9876543210' });
  assert.equal(persisted.broker, null);
  assert.deepEqual(lrBrokerUpsert.filter, { normalizedName: 'abc transport' });
  assert.equal(lrBrokerUpsert.update.$setOnInsert.normalizedContact, '9876543210');
  assert.equal(quota.used, 0);
  assert.equal(mainBrokerRecords, 0); assert.equal(vehicleRecords, 0); assert.equal(mutationLogs, 0);
});

test('same normalized LRBroker name reuses its directory entry without changing master contact', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Load, 'create', async (input) => ({ ...input, _id: loadId }));
  let upsert;
  t.mock.method(LRBroker, 'updateOne', async (_filter, update) => { upsert = update; return { matchedCount: 1, upsertedCount: 0 }; });
  const res = response();
  await createLoad({ body: { ...valid, lrBroker: { name: 'abc TRANSPORT', contactNumber: '1111111111' } }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(res.result().body.data.brokerSnapshot.mobile, '1111111111');
  assert.equal(upsert.$set, undefined);
  assert.equal(upsert.$setOnInsert.contactNumber, '1111111111');
});

test('failed Load persistence creates no LRBroker record', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  const failure = new Error('load write failed');
  t.mock.method(Load, 'create', async () => { throw failure; });
  t.mock.method(LRBroker, 'updateOne', async () => assert.fail('LRBroker sync must follow successful Load persistence'));
  let forwarded;
  await createLoad({ body: { ...valid, lrBroker: { name: 'Orphan Risk', contactNumber: '987' } }, identity: { id: loadId, accountType: 'employee' } }, response(), (error) => { forwarded = error; });
  assert.equal(forwarded, failure);
});

test('LRParty sync failure rolls back newly created Load and inserted LRParty records', async (t) => {
  t.mock.method(Load, 'exists', async (filter) => filter.lrNumber ? false : false);
  t.mock.method(Load, 'create', async (input) => ({ ...input, _id: loadId }));
  let updateCalls = 0; const deletedParty = []; let deletedLoad;
  t.mock.method(LRParty, 'updateOne', async () => { updateCalls += 1; if (updateCalls === 1) return { upsertedCount: 1 }; throw new Error('LR party write failed'); });
  t.mock.method(LRParty, 'deleteOne', async (filter) => { deletedParty.push(filter); });
  t.mock.method(Load, 'deleteOne', async (filter) => { deletedLoad = filter; });
  let forwarded;
  await createLoad({ body: { ...valid, consignor: { name: 'Sender' }, consignee: { name: 'Receiver' } }, identity: { id: loadId, accountType: 'employee' } }, response(), (error) => { forwarded = error; });
  assert.ok(forwarded);
  assert.deepEqual(deletedLoad, { _id: loadId });
  assert.deepEqual(deletedParty, [{ normalizedName: 'sender' }]);
});

test('LRBroker sync failure after Party sync rolls back the Load and newly inserted Party directory entry', async (t) => {
  t.mock.method(Load, 'exists', async (filter) => filter.lrNumber ? false : false);
  t.mock.method(Load, 'create', async (input) => ({ ...input, _id: loadId }));
  let deletedLoad; const deletedParties = [];
  t.mock.method(LRParty, 'updateOne', async () => ({ upsertedCount: 1 }));
  t.mock.method(LRParty, 'deleteOne', async (filter) => deletedParties.push(filter));
  t.mock.method(LRBroker, 'updateOne', async () => { throw new Error('LR Broker sync failed'); });
  t.mock.method(Load, 'deleteOne', async (filter) => { deletedLoad = filter; });
  let forwarded;
  await createLoad({ body: { ...valid, consignor: { name: 'Rollback Sender' }, lrBroker: { name: 'Rollback Broker' } }, identity: { id: loadId, accountType: 'employee' } }, response(), (error) => { forwarded = error; });
  assert.ok(forwarded);
  assert.deepEqual(deletedLoad, { _id: loadId });
  assert.deepEqual(deletedParties, [{ normalizedName: 'rollback sender' }]);
});
test('custom Broker snapshots save on Load without creating or modifying a Broker record', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Broker, 'create', async () => assert.fail('Custom Broker must not create a master record'));
  t.mock.method(Broker.prototype, 'save', async () => assert.fail('Custom Broker must not save a master record'));
  let persisted;
  t.mock.method(Load, 'create', async (data) => { persisted = data; return data; });
  const req = { body: { ...valid, customBroker: { name: '  Shree Balaji Transport ', mobile: '98765-43210', companyName: '  Balaji Logistics ' , _id: 'fake', status: 'inactive', routes: [{ from: 'x', to: 'y' }] } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.deepEqual(persisted.brokerSnapshot, { broker: null, name: 'Shree Balaji Transport', companyName: 'Balaji Logistics', mobile: '98765-43210' });
  assert.equal(persisted.broker, null);
  assert.equal('routes' in persisted.brokerSnapshot, false);
});

test('custom Broker accepts name alone and rejects missing name or contradictory existing reference', async (t) => {
  assert.deepEqual(validateBody({ ...valid, customBroker: { name: 'Broker Name', mobile: '' } }), {});
  assert.ok(validateBody({ ...valid, customBroker: { name: '  ' } }).customBrokerName);
  assert.ok(validateBody({ ...valid, broker: '507f1f77bcf86cd799439011', customBroker: { name: 'Broker Name' } }).customBroker);
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Broker, 'create', async () => assert.fail('Do not create a Broker master record'));
  let persisted;
  t.mock.method(Load, 'create', async (data) => { persisted = data; return data; });
  const res = response();
  await createLoad({ body: { ...valid, customBroker: { name: 'Only Name', mobile: '' } }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(persisted.brokerSnapshot.name, 'Only Name');
  assert.equal(persisted.brokerSnapshot.mobile, '');
  assert.equal(persisted.brokerSnapshot.broker, null);
});

test('existing Broker IDs continue to produce authoritative snapshots from Broker records', async (t) => {
  const brokerId = '507f1f77bcf86cd799439017';
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Broker, 'findById', () => ({ select: () => ({ lean: async () => ({ _id: brokerId, name: 'Saved Broker', companyName: 'Saved Company', mobile: '9876543210' }) }) }));
  t.mock.method(Broker, 'create', async () => assert.fail('Existing Broker selection must not create a record'));
  let persisted;
  t.mock.method(Load, 'create', async (data) => { persisted = data; return data; });
  const res = response();
  await createLoad({ body: { ...valid, broker: brokerId, brokerSnapshot: { name: 'Spoofed Broker', mobile: '111' }, brokerName: 'Spoofed' }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(String(persisted.broker), brokerId);
  assert.deepEqual(persisted.brokerSnapshot, { broker: brokerId, name: 'Saved Broker', companyName: 'Saved Company', mobile: '9876543210' });
});

test('LRParty snapshot creation and Custom Broker snapshot coexist without main master writes', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(LRParty, 'updateOne', async () => ({ upsertedCount: 1 }));
  t.mock.method(Party, 'create', async () => assert.fail('LR Parties must not create main Party records'));
  t.mock.method(Broker, 'create', async () => assert.fail('Custom Broker must stay snapshot-only'));
  let persisted;
  t.mock.method(Load, 'create', async (data) => { persisted = data; return data; });
  const req = { body: { ...valid, consignor: { name: 'New Sender', contactNumber: '9876543210' }, customBroker: { name: 'Local Carrier', mobile: '' } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(persisted.consignor.name, 'New Sender');
  assert.equal(persisted.consignor.contactNumber, '9876543210');
  assert.equal(persisted.broker, null);
  assert.equal(persisted.brokerSnapshot.name, 'Local Carrier');
});

test('general Load edit preserves a custom Broker snapshot without a master reference', async (t) => {
  const current = { _id: loadId, status: 'pending_loading', history: [], consignor: {}, consignee: {} };
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  t.mock.method(Broker, 'create', async () => assert.fail('Editing a custom snapshot must not create a Broker'));
  const req = { params: { id: loadId }, body: { customBroker: { name: 'Shree Balaji Transport', mobile: '' } }, identity: { id: loadId, accountType: 'admin' } };
  const res = response();
  await updateLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(changes.broker, null);
  assert.deepEqual(changes.brokerSnapshot, { broker: null, name: 'Shree Balaji Transport', companyName: '', mobile: '' });
});

test('existing Load changes Broker from custom or none to authoritative Existing Broker snapshot', async (t) => {
  const brokerId = '507f1f77bcf86cd799439019';
  t.mock.method(Load, 'findById', async () => ({ _id: loadId, status: 'loaded', history: [] }));
  t.mock.method(Broker, 'findById', () => ({ select: () => ({ lean: async () => ({ _id: brokerId, name: 'Authoritative Broker', companyName: 'Verified Company', mobile: '9876543210' }) }) }));
  t.mock.method(Broker, 'create', async () => assert.fail('Broker change must not create a Broker'));
  t.mock.method(Broker.prototype, 'save', async () => assert.fail('Broker change must not save a Broker'));
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return update; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { broker: brokerId, brokerSnapshot: { name: 'Spoof', mobile: '111' } }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(String(changes.broker), brokerId);
  assert.deepEqual(changes.brokerSnapshot, { broker: brokerId, name: 'Authoritative Broker', companyName: 'Verified Company', mobile: '9876543210' });
  assert.equal(changes.history.at(-1).event, 'edited');
});

test('unrelated edit preserves dangling Broker, Consignor, and Consignee references with snapshots', async (t) => {
  const brokerId = '507f1f77bcf86cd799439015';
  const consignorId = '507f1f77bcf86cd799439016';
  const consigneeId = '507f1f77bcf86cd799439017';
  const current = {
    _id: loadId, lrNumber: 'LR-DANGLING', status: 'loaded', history: [],
    broker: brokerId,
    brokerSnapshot: { broker: brokerId, name: 'Snapshot Broker', companyName: 'Snapshot Logistics', mobile: '9876543210' },
    consignor: { party: consignorId, name: 'Snapshot Sender', contactNumber: '9111111111' },
    consignee: { party: consigneeId, name: 'Snapshot Receiver', contactNumber: '9222222222' },
  };
  t.mock.method(Load, 'findById', async () => current);
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Party, 'findById', () => ({ select: () => ({ lean: async () => null }) }));
  t.mock.method(Broker, 'findById', () => ({ select: () => ({ lean: async () => null }) }));
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const req = {
    params: { id: loadId },
    body: {
      lrNumber: 'LR-DANGLING', from: 'Origin Updated', to: 'Destination',
    },
    identity: { id: loadId, accountType: 'admin' },
  };
  const res = response();
  await updateLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(changes.from, 'Origin Updated');
  assert.equal(changes.broker, undefined);
  assert.equal(changes.brokerSnapshot, undefined);
  assert.equal(changes.consignor, undefined);
  assert.equal(changes.consignee, undefined);
  assert.deepEqual(res.result().body.data.brokerSnapshot, current.brokerSnapshot);
  assert.deepEqual(res.result().body.data.consignor, current.consignor);
  assert.deepEqual(res.result().body.data.consignee, current.consignee);
});

test('editing Party and Broker details updates only Load snapshots and does not touch any directory or master', async (t) => {
  const current = { _id: loadId, status: 'pending_loading', history: [], consignor: {}, consignee: {}, brokerSnapshot: {} };
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  for (const [model, method] of [[Party, 'findById'], [Party, 'create'], [Broker, 'findById'], [Broker, 'create'], [LRParty, 'updateOne'], [LRBroker, 'updateOne'], [EmployeeBrokerUpdateQuota, 'findOneAndUpdate']]) {
    t.mock.method(model, method, async () => assert.fail(`${model.modelName}.${method} must not be called while editing a Load snapshot`));
  }
  const body = {
    consignor: { party: null, name: 'Updated Sender', contactNumber: '1111111111' },
    consignee: { party: null, name: 'Updated Receiver', contactNumber: '2222222222' },
    lrBroker: { name: 'Updated Carrier', contactNumber: '3333333333' },
  };
  const res = response();
  await updateLoad({ params: { id: loadId }, body, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.deepEqual(changes.consignor, body.consignor);
  assert.deepEqual(changes.consignee, body.consignee);
  assert.equal(changes.broker, null);
  assert.deepEqual(changes.brokerSnapshot, { broker: null, name: 'Updated Carrier', companyName: '', mobile: '3333333333' });
});

test('clearing Broker fields in Edit Load removes a historical reference and needs no master record', async (t) => {
  const brokerId = '507f1f77bcf86cd799439075';
  const current = { _id: loadId, status: 'loaded', history: [], broker: brokerId, brokerSnapshot: { broker: brokerId, name: 'Old Carrier', companyName: 'Old Co', mobile: '9876543210' } };
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  t.mock.method(Broker, 'findById', async () => assert.fail('Removing a snapshot must not require the old Main Broker'));
  for (const [model, method] of [[LRParty, 'updateOne'], [LRBroker, 'updateOne'], [Broker, 'create'], [EmployeeBrokerUpdateLog, 'create'], [EmployeeBrokerUpdateQuota, 'findOneAndUpdate']]) {
    t.mock.method(model, method, async () => assert.fail(`${model.modelName}.${method} must not run when removing a Load-local Broker`));
  }
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { lrBroker: { name: '', contactNumber: '' } }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(changes.broker, null);
  assert.deepEqual(changes.brokerSnapshot, { broker: null, name: '', companyName: '', mobile: '' });
});

test('existing Load can remove Custom or Existing Broker with an explicit No Broker update', async (t) => {
  t.mock.method(Load, 'findById', async () => ({ _id: loadId, status: 'pending_loading', history: [] }));
  t.mock.method(Broker, 'create', async () => assert.fail('Removing a Broker must not write a Broker'));
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return update; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { broker: null }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(changes.broker, null);
  assert.deepEqual(changes.brokerSnapshot, { broker: null, name: '', companyName: '', mobile: '' });
});

test('legacy client new Party draft maps to LRParty snapshots without main Party duplicate/create flow', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  let persisted;
  t.mock.method(Load, 'create', async (input) => { persisted = input; return { ...input, _id: loadId }; });
  t.mock.method(LRParty, 'updateOne', async () => ({ upsertedCount: 1 }));
  t.mock.method(Party, 'find', async () => assert.fail('Main Party duplicate flow must not be used'));
  t.mock.method(Party, 'create', async () => assert.fail('Main Party creation must not be used'));
  const res = response();
  await createLoad({ body: { ...valid, consignor: {}, consignorNewParty: { companyName: 'Sender', email: 'sender@example.com' } }, identity: { id: loadId, accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(persisted.consignor.name, 'Sender');
});
test('existing Admin Load update flow accepts and trims memoNumber', async (t) => {
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Load, 'findById', async () => ({ status: 'pending_loading', history: [] }));
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...update, _id: loadId }; });
  const req = { params: { id: loadId }, body: { memoNumber: '  BWD-CHN-22 ' }, identity: { id: loadId, accountType: 'admin' } };
  const res = response();
  await updateLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(changes.memoNumber, 'BWD-CHN-22');
});

test('unrelated Admin edit leaves loading and delivery timestamps exact and creates no date correction Activity', async (t) => {
  const loaded = new Date('2026-12-18T12:05:00.000Z');
  const delivered = new Date('2026-12-18T15:20:00.000Z');
  const current = { _id: loadId, status: 'completed', loadedAt: loaded, unloadedAt: delivered, history: [] };
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { vehicleNumber: 'MH-01-AA-1234' }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal('loadedAt' in changes, false);
  assert.equal('unloadedAt' in changes, false);
  assert.deepEqual(changes.history.map(({ event }) => event), ['edited']);
  assert.equal(current.loadedAt.toISOString(), '2026-12-18T12:05:00.000Z');
  assert.equal(current.unloadedAt.toISOString(), '2026-12-18T15:20:00.000Z');
});

test('Admin can correct both operational timestamps without changing status and records field-specific history', async (t) => {
  const originalLoadedAt = new Date('2026-12-01T04:30:00.000Z');
  const originalUnloadedAt = new Date('2026-12-02T04:30:00.000Z');
  const current = { _id: loadId, status: 'completed', loadedAt: originalLoadedAt, unloadedAt: originalUnloadedAt, history: [] };
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  const req = { params: { id: loadId }, body: { loadedAt: '2000-01-01', unloadedAt: '2000-01-02' }, identity: { id: loadId, accountType: 'admin', name: 'Admin User' } };
  await updateLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(changes.loadedAt.toISOString(), '2000-01-01T04:30:00.000Z');
  assert.equal(changes.unloadedAt.toISOString(), '2000-01-02T04:30:00.000Z');
  assert.equal(changes.status, undefined);
  assert.equal(current.status, 'completed');
  assert.deepEqual(changes.history.map(({ event }) => event), ['Loading Date Updated', 'Delivery Date Updated']);
  assert.equal(changes.history[0].previousValue.toISOString(), originalLoadedAt.toISOString());
  assert.equal(changes.history[0].newValue.toISOString(), '2000-01-01T04:30:00.000Z');
  assert.equal(changes.history[0].accountType, 'admin');
});

test('general Admin edit rejects status changes and leaves workflow state untouched', async (t) => {
  const current = { _id: loadId, status: 'pending_loading', history: [] };
  t.mock.method(Load, 'findById', async () => current);
  let writes = 0;
  t.mock.method(Load, 'findByIdAndUpdate', async () => { writes += 1; return current; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { status: 'loaded' }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 400);
  assert.equal(writes, 0);
  assert.equal(current.status, 'pending_loading');
});

test('Admin accepts historical Loading Date corrections and unchanged values create no date correction event', async (t) => {
  const historical = new Date('2000-01-01T00:00:00.000Z');
  const current = { _id: loadId, status: 'loaded', loadedAt: historical, history: [] };
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { loadedAt: historical.toISOString() }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.deepEqual(changes.history.map(({ event }) => event), ['edited']);
});

test('Admin can correct either timestamp independently', async (t) => {
  for (const [field, value, event] of [
    ['loadedAt', '2026-01-01T00:00:00Z', 'Loading Date Updated'],
    ['unloadedAt', '2026-01-03T00:00:00Z', 'Delivery Date Updated'],
  ]) {
    const current = { _id: loadId, status: 'in_transit', loadedAt: new Date('2026-01-02T00:00:00Z'), unloadedAt: null, history: [] };
    t.mock.method(Load, 'findById', async () => current);
    let changes;
    t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
    const res = response();
    await updateLoad({ params: { id: loadId }, body: { [field]: value }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
    assert.equal(res.result().status, 200);
    assert.ok(changes.history.some((entry) => entry.event === event));
    t.mock.reset();
  }
});

test('same-calendar-day delivery correction preserves existing time and passes timestamp ordering', async (t) => {
  const loadedAt = new Date('2026-12-18T11:30:00.000Z'); // 5:00 PM IST
  const unloadedAt = new Date('2026-12-18T15:30:00.000Z'); // 9:00 PM IST
  const current = { _id: loadId, status: 'completed', loadedAt, unloadedAt, history: [] };
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { unloadedAt: '2026-12-18' }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(changes.unloadedAt.toISOString(), unloadedAt.toISOString());
  assert.equal(changes.history.some(({ event }) => event === 'Delivery Date Updated'), false);
});

test('new loading and delivery dates on the same day use defaults that preserve ordering', async (t) => {
  const current = { _id: loadId, status: 'in_transit', loadedAt: null, unloadedAt: null, history: [] };
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  await updateLoad({ params: { id: loadId }, body: { loadedAt: '2026-12-18', unloadedAt: '2026-12-18' }, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.ok(changes.loadedAt < changes.unloadedAt);
  assert.equal(changes.loadedAt.toISOString(), '2026-12-17T18:30:00.000Z');
  assert.equal(changes.unloadedAt.toISOString(), '2026-12-18T18:29:59.999Z');
});

test('delivery correction appends an audit event without rewriting completion history', async (t) => {
  const completionAt = new Date('2026-12-21T12:05:00.000Z');
  const current = { _id: loadId, status: 'completed', loadedAt: new Date('2026-12-18T12:05:00.000Z'), unloadedAt: completionAt, history: [{ event: 'completed', at: completionAt, newStatus: 'completed', user: loadId, accountType: 'employee' }] };
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  const before = Date.now();
  await updateLoad({ params: { id: loadId }, body: { unloadedAt: '2026-12-20' }, identity: { id: loadId, accountType: 'admin', name: 'Admin User' } }, res, (error) => { throw error; });
  const after = Date.now();
  assert.equal(res.result().status, 200);
  assert.equal(changes.history[0].event, 'completed');
  assert.equal(changes.history[0].at, completionAt);
  assert.equal(changes.unloadedAt.toISOString(), '2026-12-20T12:05:00.000Z');
  assert.equal(changes.history.at(-1).event, 'Delivery Date Updated');
  assert.ok(changes.history.at(-1).at.getTime() >= before && changes.history.at(-1).at.getTime() <= after);
  assert.equal(changes.history.at(-1).accountType, 'admin');
});

test('date correction rejects malformed dates and loading later than delivery without writing', async (t) => {
  const current = { _id: loadId, status: 'completed', loadedAt: new Date('2026-01-01T00:00:00Z'), unloadedAt: new Date('2026-01-02T00:00:00Z'), history: [] };
  t.mock.method(Load, 'findById', async () => current);
  let writes = 0;
  t.mock.method(Load, 'findByIdAndUpdate', async () => { writes += 1; return current; });
  for (const body of [{ loadedAt: '2026-02-30T10:00:00Z' }, { loadedAt: '2026-01-03T00:00:00Z' }]) {
    const res = response();
    await updateLoad({ params: { id: loadId }, body, identity: { id: loadId, accountType: 'admin' } }, res, (error) => { throw error; });
    assert.equal(res.result().status, 400);
  }
  assert.equal(writes, 0);
});

test('E-Way expiry list filter combines with normal Load search filters', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  const query = listQuery({ query: { q: 'LR-10', ewayStatus: 'expiresToday' } }, now);
  assert.ok(query.$or);
  const expiryFilter = query.$and.find((filter) => filter.$or?.[0]?.ewayBillExpiresAt);
  assert.deepEqual(expiryFilter.$or[0].ewayBillExpiresAt, { $gte: now, $lt: new Date('2026-12-13T18:30:00.000Z') });
  assert.deepEqual(expiryFilter.$or[0].ewayBillNumber, { $exists: true, $nin: ['', null] });
  assert.deepEqual(expiryFilter.$or[1].ewayBills.$elemMatch.expiryDate, expiryFilter.$or[0].ewayBillExpiresAt);
});

test('general Load search includes memoNumber', () => {
  const query = listQuery({ query: { q: 'VHE/26-27/145' } });
  assert.ok(query.$or.some((condition) => condition.memoNumber?.test('VHE/26-27/145')));
  const brokerQuery = listQuery({ query: { q: 'Shree Balaji Transport' } });
  assert.ok(brokerQuery.$or.some((condition) => condition['brokerSnapshot.name']?.test('Shree Balaji Transport')));
  assert.ok(brokerQuery.$or.some((condition) => condition['brokerSnapshot.companyName']?.test('Shree Balaji Transport')));
});

test('general Load search matches secondary plural points and legacy singular fields', () => {
  const query = listQuery({ query: { q: 'Hyderabad' } });
  for (const field of ['loadingPoints', 'unloadingPoints', 'loadingPoint', 'unloadingPoint']) {
    assert.ok(query.$or.some((condition) => condition[field]?.test('Hyderabad')));
  }
});

const loadId = '507f1f77bcf86cd799439011';
const loadedAt = new Date('2026-12-14T04:00:00.000Z');
const snapshots = { consignor: { name: 'Sender', party: 'party-1' }, consignee: { name: 'Receiver', party: 'party-2' }, brokerSnapshot: { name: 'Broker', companyName: 'Broker Co' } };
function response() {
  let statusCode = 200; let body;
  return { status(code) { statusCode = code; return this; }, json(value) { body = value; return this; }, result() { return { status: statusCode, body }; } };
}
function mockTransition(t, { status = 'in_transit', accountType = 'admin', updateResult = 'updated', currentLoadedAt = loadedAt, currentUnloadedAt = null } = {}) {
  const current = { _id: loadId, status, loadedAt: currentLoadedAt, unloadedAt: currentUnloadedAt, history: [], ...snapshots };
  let persisted;
  t.mock.method(Load, 'findById', async () => current);
  t.mock.method(Load, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(filter._id, loadId);
    assert.equal(filter.status, status);
    persisted = update;
    return updateResult === 'updated' ? { ...current, ...update } : updateResult;
  });
  const req = { params: { id: loadId }, body: {}, identity: { id: `${accountType}-1`, accountType, name: `Test ${accountType}` } };
  return { req, current, persisted: () => persisted };
}

for (const accountType of ['admin', 'employee']) test(`${accountType} can mark an in-transit Load delivered`, async (t) => {
  const setup = mockTransition(t, { accountType });
  setup.req.body = { deliveryDate: '2000-01-01', deliveryTime: '00:01', unloadedAt: '2000-01-01T00:00:00Z' };
  const before = Date.now();
  const res = response();
  await markDelivered(setup.req, res, (error) => { throw error; });
  const after = Date.now();
  const result = res.result();
  assert.equal(result.status, 200);
  assert.equal(result.body.data.status, 'completed');
  assert.ok(result.body.data.unloadedAt.getTime() >= before && result.body.data.unloadedAt.getTime() <= after);
  const event = result.body.data.history.at(-1);
  assert.equal(event.event, 'completed');
  assert.equal(event.newStatus, 'completed');
  assert.equal(event.user, `${accountType}-1`);
  assert.equal(event.accountType, accountType);
  assert.equal(event.at, result.body.data.unloadedAt);
  assert.deepEqual(result.body.data.consignor, snapshots.consignor);
  assert.deepEqual(result.body.data.consignee, snapshots.consignee);
  assert.deepEqual(result.body.data.brokerSnapshot, snapshots.brokerSnapshot);
});

test('Mark Loaded records server action time and ignores createdAt or client timestamps', async (t) => {
  const setup = mockTransition(t, { status: 'pending_loading', currentLoadedAt: null });
  setup.current.createdAt = new Date('2000-01-01T00:00:00.000Z');
  setup.req.body = { status: 'loaded', loadedAt: '2000-01-01T00:00:00Z' };
  const before = Date.now();
  const res = response();
  await updateStatus(setup.req, res, (error) => { throw error; });
  const after = Date.now();
  assert.equal(res.result().status, 200);
  assert.equal(res.result().body.data.status, 'loaded');
  assert.ok(setup.persisted().loadedAt.getTime() >= before && setup.persisted().loadedAt.getTime() <= after);
  assert.notEqual(setup.persisted().loadedAt.toISOString(), setup.current.createdAt.toISOString());
});

test('Mark In Transit preserves an Admin-corrected Loading Date', async (t) => {
  const corrected = new Date('2026-12-18T12:05:00.000Z');
  const setup = mockTransition(t, { status: 'loaded', currentLoadedAt: corrected });
  setup.req.body = { status: 'in_transit', loadedAt: '2000-01-01T00:00:00Z' };
  const res = response();
  await updateStatus(setup.req, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(setup.persisted().status, 'in_transit');
  assert.equal('loadedAt' in setup.persisted(), false);
  assert.equal(res.result().body.data.loadedAt.toISOString(), corrected.toISOString());
});

test('delivery accepts normalized India-offset timestamps and rejects timezone-ambiguous values', () => {
  assert.equal(parseDeliveryDateTime({ unloadedAt: '2026-12-14T11:00:00+05:30' }).toISOString(), '2026-12-14T05:30:00.000Z');
  assert.equal(parseDeliveryDateTime({ unloadedAt: '2026-12-14T11:00:00' }), null);
  assert.equal(parseDeliveryDateTime({ unloadedAt: '2026-02-30T11:00:00+05:30' }), null);
  assert.equal(parseDeliveryDateTime({ unloadedAt: '2026-12-14T11:00:00+15:00' }), null);
  assert.equal(parseDeliveryDateTime({ deliveryDate: '2026-02-30', deliveryTime: '11:00' }), null);
  assert.equal(parseDeliveryDateTime({ deliveryDate: '2026-12-14', deliveryTime: '25:00' }), null);
});

test('Delivery Date uses server time and ignores client-supplied operational time fields', () => {
  const now = new Date('2026-12-14T05:30:45.000Z');
  assert.equal(parseDeliveryDate({ deliveryDate: '2026-12-14', deliveryTime: '23:59' }, now).toISOString(), '2026-12-14T05:30:45.000Z');
  assert.equal(parseDeliveryDate({ unloadedAt: '2000-01-01T00:00:00Z' }, now).toISOString(), now.toISOString());
  assert.equal(parseDeliveryDate({ deliveryDate: '2026-02-30' }, now), null);
});

test('normal delivery ignores client-supplied dates and records current server time', async (t) => {
  const setup = mockTransition(t, { accountType: 'employee' });
  setup.req.body = { deliveryDate: '2000-01-01', unloadedAt: '2000-01-01T00:00:00Z' };
  const before = Date.now();
  const res = response();
  await markDelivered(setup.req, res, (error) => { throw error; });
  const after = Date.now();
  assert.equal(res.result().status, 200);
  assert.ok(setup.persisted().unloadedAt.getTime() >= before && setup.persisted().unloadedAt.getTime() <= after);
  assert.equal(setup.persisted().history.at(-1).at, setup.persisted().unloadedAt);
});

test('completed Loads cannot be delivered twice and original delivery time is not overwritten', async (t) => {
  const completedAt = new Date('2026-12-14T05:30:00.000Z');
  const setup = mockTransition(t, { status: 'completed' });
  setup.current.unloadedAt = completedAt;
  setup.req.body = { unloadedAt: '2026-12-14T12:00:00+05:30' };
  const res = response();
  await markDelivered(setup.req, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
  assert.equal(setup.persisted(), undefined);
  assert.equal(setup.current.unloadedAt, completedAt);
});

test('stale concurrent delivery transition returns conflict and writes no second history event', async (t) => {
  const setup = mockTransition(t, { updateResult: null });
  setup.req.body = { deliveryDate: '2026-12-20', deliveryTime: '11:00' };
  const res = response();
  await markDelivered(setup.req, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
  assert.equal(setup.persisted().history.length, 1);
});

test('existing status endpoint still supports the pending → loaded → in-transit → completed flow', async (t) => {
  const sequence = [
    { current: 'pending_loading', body: { status: 'loaded', loadedAt: '2026-12-14T09:00:00+05:30' } },
    { current: 'loaded', body: { status: 'in_transit' } },
    { current: 'in_transit', body: { status: 'completed', unloadedAt: '2026-12-14T11:00:00+05:30' } },
  ];
  for (const item of sequence) {
    const setup = mockTransition(t, { status: item.current });
    setup.req.body = item.body;
    const res = response();
    await updateStatus(setup.req, res, (error) => { throw error; });
    assert.equal(res.result().status, 200);
    assert.equal(res.result().body.data.status, item.body.status);
  }
});

test('completed Loads remain retrievable through the existing status filter', () => {
  assert.equal(listQuery({ query: { status: 'completed' } }).status, 'completed');
});

test('active Load register excludes completed records while retaining other statuses', () => {
  assert.deepEqual(listQuery({ query: { status: 'active' } }).status, { $ne: 'completed' });
});

test('delivery route uses shared authentication without granting general Employee edits', () => {
  const delivery = loadRoutes.stack.find((entry) => entry.route?.path === '/:id/delivered' && entry.route.methods.patch);
  assert.ok(delivery);
  assert.equal(delivery.route.stack.length, 1);
  assert.equal(delivery.route.stack[0].name, 'markDelivered');
  const edit = loadRoutes.stack.find((entry) => entry.route?.path === '/:id' && entry.route.methods.patch);
  assert.ok(edit.route.stack.some((entry) => entry.name === 'requireAdmin'));
});

test('Load delete route is Admin-only', () => {
  const deletion = loadRoutes.stack.find((entry) => entry.route?.path === '/:id' && entry.route.methods.delete);
  assert.ok(deletion);
  assert.equal(deletion.route.stack.at(-2).name, 'requireAdmin');
  assert.equal(deletion.route.stack.at(-1).name, 'deleteLoad');
});

test('authorized Load deletion permanently removes only a POD-free Load', async (t) => {
  const id = '507f1f77bcf86cd799439011';
  const current = { _id: id, podDocuments: [] };
  let filter;
  t.mock.method(Load, 'findById', () => ({ select: async () => current }));
  t.mock.method(Load, 'findOneAndDelete', async (value) => { filter = value; return current; });
  const res = response();
  await deleteLoad({ params: { id } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(res.result().body.message, 'Load permanently deleted');
  assert.deepEqual(filter, { _id: id, $or: [{ podDocuments: { $exists: false } }, { podDocuments: { $size: 0 } }] });
});

test('Load deletion rejects attached PODs without deleting metadata or R2 objects', async (t) => {
  const id = '507f1f77bcf86cd799439011';
  t.mock.method(Load, 'findById', () => ({ select: async () => ({ _id: id, podDocuments: [{ id: 'pod-1' }] }) }));
  t.mock.method(Load, 'findOneAndDelete', async () => assert.fail('POD-attached Load must not be deleted'));
  const res = response();
  await deleteLoad({ params: { id } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
  assert.match(res.result().body.error.message, /POD documents are attached/);
});

test('Load deletion handles invalid, missing, already changed and database failure cases', async (t) => {
  const invalid = response();
  await deleteLoad({ params: { id: 'invalid' } }, invalid, (error) => { throw error; });
  assert.equal(invalid.result().status, 400);

  t.mock.method(Load, 'findById', () => ({ select: async () => null }));
  const missing = response();
  await deleteLoad({ params: { id: loadId } }, missing, (error) => { throw error; });
  assert.equal(missing.result().status, 404);

  t.mock.method(Load, 'findById', () => ({ select: async () => ({ _id: loadId, podDocuments: [] }) }));
  t.mock.method(Load, 'findOneAndDelete', async () => null);
  const changed = response();
  await deleteLoad({ params: { id: loadId } }, changed, (error) => { throw error; });
  assert.equal(changed.result().status, 409);

  const failure = new Error('database unavailable');
  t.mock.method(Load, 'findOneAndDelete', async () => { throw failure; });
  let forwarded;
  await deleteLoad({ params: { id: loadId } }, response(), (error) => { forwarded = error; });
  assert.equal(forwarded, failure);
});

test('unauthenticated requests are rejected by the Load router authentication middleware', async () => {
  const res = response();
  await authenticateAny({ headers: {} }, res, () => assert.fail('unauthenticated request must not pass'));
  assert.equal(res.result().status, 401);
});

test('Employee deletion request is rejected by the Admin authorization middleware', () => {
  const res = response();
  requireAdmin({ employee: { _id: 'employee-1' } }, res, () => assert.fail('Employee must not pass the Load delete Admin gate'));
  assert.equal(res.result().status, 403);
});

const loadActor = { id: '507f1f77bcf86cd799439012', accountType: 'admin', name: 'VHE Admin', displayName: 'VHE Admin' };
function mockRemark(t, { result = 'updated', initialRemarks = [], accountType = 'admin' } = {}) {
  const original = {
    _id: loadId, status: 'completed', unloadedAt: new Date('2026-12-14T05:30:00.000Z'), loadedAt, ewayBillNumber: 'EWB-123', ewayBillExpiresAt: new Date('2026-12-20T00:00:00.000Z'),
    remarks: initialRemarks, history: [{ event: 'completed', newStatus: 'completed', user: loadActor.id, accountType: 'admin' }],
    ...snapshots,
  };
  const updates = [];
  t.mock.method(Load, 'findOneAndUpdate', async (filter, update, options) => {
    assert.deepEqual(filter, { _id: loadId });
    updates.push({ update, options });
    if (result !== 'updated') return result;
    original.remarks = [...original.remarks, ...update.$push.remarks.$each].sort((a, b) => a.createdAt - b.createdAt);
    return { ...original, remarks: [...original.remarks] };
  });
  const req = { params: { id: loadId }, body: { text: ' Driver reached Pune. ' }, identity: { ...loadActor, accountType, email: 'private@example.com' } };
  return { req, original, updates };
}

for (const accountType of ['admin', 'employee']) test(`${accountType} can append a Load operational remark`, async (t) => {
  const setup = mockRemark(t, { accountType });
  const res = response();
  await addLoadRemark(setup.req, res, (error) => { throw error; });
  const result = res.result();
  assert.equal(result.status, 201);
  assert.equal(result.body.data.remarks[0].text, 'Driver reached Pune.');
  assert.equal(result.body.data.remarks[0].accountType, accountType);
});

test('remark append trims surrounding whitespace and preserves internal text', async (t) => {
  const setup = mockRemark(t);
  setup.req.body.text = '  Driver   reached Pune.  ';
  const res = response();
  await addLoadRemark(setup.req, res, (error) => { throw error; });
  assert.equal(res.result().body.data.remarks[0].text, 'Driver   reached Pune.');
});

test('missing, empty and whitespace-only remarks are rejected', async () => {
  for (const body of [{}, { text: '' }, { text: '   \n  ' }, { text: 123 }]) {
    const res = response();
    await addLoadRemark({ params: { id: loadId }, body, identity: loadActor }, res, (error) => { throw error; });
    assert.equal(res.result().status, 400);
  }
});

test('remarks over 1500 characters are rejected', async () => {
  const res = response();
  await addLoadRemark({ params: { id: loadId }, body: { text: 'x'.repeat(1501) }, identity: loadActor }, res, (error) => { throw error; });
  assert.equal(res.result().status, 400);
});

test('invalid Load ID is rejected and a missing Load returns not found', async (t) => {
  t.mock.method(Load, 'findOneAndUpdate', async () => null);
  const invalid = response();
  await addLoadRemark({ params: { id: 'invalid' }, body: { text: 'POD received' }, identity: loadActor }, invalid, (error) => { throw error; });
  assert.equal(invalid.result().status, 400);
  const missing = response();
  await addLoadRemark({ params: { id: loadId }, body: { text: 'POD received' }, identity: loadActor }, missing, (error) => { throw error; });
  assert.equal(missing.result().status, 404);
});

test('remark actor and timestamp come from the server identity, not client fields', async (t) => {
  const setup = mockRemark(t, { accountType: 'employee' });
  setup.req.body = { text: 'POD received', createdBy: 'spoofed-user', displayName: 'Fake Admin', accountType: 'admin', createdAt: '2000-01-01T00:00:00.000Z' };
  const before = Date.now();
  const res = response();
  await addLoadRemark(setup.req, res, (error) => { throw error; });
  const saved = setup.updates[0].update.$push.remarks.$each[0];
  assert.equal(saved.createdBy, loadActor.id);
  assert.equal(saved.displayName, loadActor.displayName);
  assert.equal(saved.accountType, 'employee');
  assert.ok(saved.createdAt instanceof Date);
  assert.ok(saved.createdAt.getTime() >= before);
  assert.notEqual(saved.createdAt.toISOString(), setup.req.body.createdAt);
  assert.equal('email' in saved, false);
});

test('remark append uses one atomic remark write and does not rewrite or duplicate system history', async (t) => {
  const requestId = 'retry-key-123';
  const original = { _id: loadId, status: 'in_transit', history: [{ event: 'marked_in_transit', at: new Date('2026-12-18T10:00:00Z') }], remarks: [] };
  const inserted = [];
  let persisted = original;
  let filterSeen; let updateSeen;
  t.mock.method(Load, 'findOneAndUpdate', async (filter, update) => {
    filterSeen = filter; updateSeen = update;
    if (inserted.some((remark) => remark.requestId === requestId)) return null;
    inserted.push(...update.$push.remarks.$each);
    persisted = { ...original, remarks: [...inserted] };
    return persisted;
  });
  t.mock.method(Load, 'findOne', async (filter) => {
    assert.deepEqual(filter, { _id: loadId, 'remarks.requestId': requestId });
    return persisted;
  });
  const req = { params: { id: loadId }, body: { text: 'Driver reached unloading point', requestId }, identity: { ...loadActor, accountType: 'employee' } };
  const first = response(); const retry = response();
  await addLoadRemark(req, first, (error) => { throw error; });
  await addLoadRemark(req, retry, (error) => { throw error; });
  assert.equal(first.result().status, 201);
  assert.equal(retry.result().status, 200);
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].requestId, requestId);
  assert.deepEqual(filterSeen['remarks.requestId'], { $ne: requestId });
  assert.deepEqual(Object.keys(updateSeen.$push), ['remarks']);
  assert.deepEqual(persisted.history, original.history);
});

test('concurrent retries with the same remark request ID persist one remark record', async (t) => {
  const requestId = 'parallel-key-123'; const stored = [];
  const persisted = { _id: loadId, status: 'loaded', history: [], remarks: stored };
  t.mock.method(Load, 'findOneAndUpdate', async (_filter, update) => {
    const remark = update.$push.remarks.$each[0];
    if (stored.some((item) => item.requestId === remark.requestId)) return null;
    stored.push(remark);
    return { ...persisted, remarks: [...stored] };
  });
  t.mock.method(Load, 'findOne', async () => ({ ...persisted, remarks: [...stored] }));
  const req = { params: { id: loadId }, body: { text: 'Same user submission', requestId }, identity: loadActor };
  const responses = [response(), response()];
  await Promise.all(responses.map((res) => addLoadRemark(req, res, (error) => { throw error; })));
  assert.deepEqual(responses.map((res) => res.result().status).sort(), [200, 201]);
  assert.equal(stored.length, 1);
});

test('failed remark persistence creates no remark Activity representation', async (t) => {
  const failure = new Error('write failed'); let attemptedUpdate; let forwarded;
  t.mock.method(Load, 'findOneAndUpdate', async (_filter, update) => { attemptedUpdate = update; throw failure; });
  const res = response();
  await addLoadRemark({ params: { id: loadId }, body: { text: 'Not persisted', requestId: 'failed-key-123' }, identity: loadActor }, res, (error) => { forwarded = error; });
  assert.equal(forwarded, failure);
  assert.deepEqual(Object.keys(attemptedUpdate.$push), ['remarks']);
  assert.equal('history' in attemptedUpdate.$push, false);
});

test('multiple remarks append in chronological order without overwriting previous remarks', async (t) => {
  const oldRemark = { text: 'Load created', createdAt: new Date('2026-12-13T00:00:00.000Z'), createdBy: loadActor.id, accountType: 'admin' };
  const setup = mockRemark(t, { initialRemarks: [oldRemark] });
  const res = response();
  await addLoadRemark(setup.req, res, (error) => { throw error; });
  assert.equal(setup.updates.length, 1);
  assert.deepEqual(setup.updates[0].update.$push.remarks.$each.map((item) => item.text), ['Driver reached Pune.']);
  assert.equal(res.result().body.data.remarks.length, 2);
  assert.equal(res.result().body.data.remarks[0].text, 'Load created');
  assert.equal(res.result().body.data.remarks[1].text, 'Driver reached Pune.');
  assert.deepEqual(setup.updates[0].update.$push.remarks.$sort, { createdAt: 1 });
});

test('Delivered Load remarks leave operational fields, snapshots, and system audit history unchanged', async (t) => {
  const setup = mockRemark(t);
  setup.req.body.text = 'Party confirmed material received';
  const before = { status: setup.original.status, loadedAt: setup.original.loadedAt, unloadedAt: setup.original.unloadedAt, ewayBillNumber: setup.original.ewayBillNumber, ewayBillExpiresAt: setup.original.ewayBillExpiresAt, history: [...setup.original.history], ...snapshots };
  const res = response();
  await addLoadRemark(setup.req, res, (error) => { throw error; });
  const updated = res.result().body.data;
  assert.equal(updated.status, before.status);
  assert.equal(updated.loadedAt, before.loadedAt);
  assert.equal(updated.unloadedAt, before.unloadedAt);
  assert.equal(updated.ewayBillNumber, before.ewayBillNumber);
  assert.equal(updated.ewayBillExpiresAt, before.ewayBillExpiresAt);
  assert.deepEqual(updated.history, before.history);
  assert.deepEqual(updated.consignor, before.consignor);
  assert.deepEqual(updated.consignee, before.consignee);
  assert.deepEqual(updated.brokerSnapshot, before.brokerSnapshot);
  assert.equal(updated.remarks.length, 1);
});

test('GET Load details returns remarks oldest to newest', async (t) => {
  const newer = { text: 'Newer', createdAt: new Date('2026-12-14T02:00:00.000Z') };
  const older = { text: 'Older', createdAt: new Date('2026-12-14T01:00:00.000Z') };
  t.mock.method(Load, 'findById', () => ({ lean: async () => ({ _id: loadId, remarks: [newer, older] }) }));
  const res = response();
  await getLoad({ params: { id: loadId } }, res, (error) => { throw error; });
  assert.deepEqual(res.result().body.data.remarks.map((item) => item.text), ['Older', 'Newer']);
});

test('GET Load details returns an empty remarks list for historical records without remarks', async (t) => {
  t.mock.method(Load, 'findById', () => ({ lean: async () => ({ _id: loadId, history: [{ event: 'created' }] }) }));
  const res = response();
  await getLoad({ params: { id: loadId } }, res, (error) => { throw error; });
  assert.deepEqual(res.result().body.data.remarks, []);
  assert.deepEqual(res.result().body.data.history, [{ event: 'created' }]);
});

test('Load details API returns dangling references and historical snapshots without populate', async (t) => {
  const historical = {
    _id: loadId, lrNumber: 'LR-DANGLING', status: 'completed',
    broker: '507f1f77bcf86cd799439099',
    brokerSnapshot: { broker: '507f1f77bcf86cd799439099', name: 'Broker Snapshot', companyName: 'Snapshot Logistics' },
    consignor: { party: '507f1f77bcf86cd799439098', name: 'Sender Snapshot' },
    consignee: { party: '507f1f77bcf86cd799439097', name: 'Receiver Snapshot' },
    remarks: [], history: [{ event: 'completed', at: new Date('2026-12-14T05:30:00.000Z') }],
  };
  const query = { lean: async () => historical };
  t.mock.method(Load, 'findById', () => query);
  const res = response();
  await getLoad({ params: { id: loadId } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(res.result().body.data.brokerSnapshot.name, 'Broker Snapshot');
  assert.equal(res.result().body.data.consignor.name, 'Sender Snapshot');
  assert.equal(res.result().body.data.consignee.name, 'Receiver Snapshot');
  assert.equal(res.result().body.data.history.length, 1);
});

test('Load register list returns dangling references with snapshots intact', async (t) => {
  const historical = { _id: loadId, broker: 'missing-broker', brokerSnapshot: { name: 'Snapshot Broker' }, consignor: { party: 'missing-party', name: 'Snapshot Sender' }, consignee: { party: 'missing-party-2', name: 'Snapshot Receiver' } };
  const query = { sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => [historical] };
  t.mock.method(Load, 'find', () => query);
  t.mock.method(Load, 'countDocuments', async () => 1);
  const res = response();
  await listLoads({ query: {} }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(res.result().body.data.results[0].brokerSnapshot.name, 'Snapshot Broker');
  assert.equal(res.result().body.data.results[0].consignor.name, 'Snapshot Sender');
  assert.equal(res.result().body.data.results[0].consignee.name, 'Snapshot Receiver');
});

test('remark route requires shared authentication and does not relax Employee edit restrictions', () => {
  const remarkRoute = loadRoutes.stack.find((entry) => entry.route?.path === '/:id/remarks' && entry.route.methods.post);
  assert.ok(remarkRoute);
  assert.equal(remarkRoute.route.stack[0].name, 'addLoadRemark');
  assert.ok(loadRoutes.stack.some((entry) => entry.name === 'authenticateAny'));
  assert.equal(loadRoutes.stack.some((entry) => entry.route?.path === '/:id/remarks' && (entry.route.methods.patch || entry.route.methods.delete)), false);
  const editRoute = loadRoutes.stack.find((entry) => entry.route?.path === '/:id' && entry.route.methods.patch);
  assert.ok(editRoute.route.stack.some((entry) => entry.name === 'requireAdmin'));
});
