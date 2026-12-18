const test = require('node:test');
const assert = require('node:assert/strict');
const { Load, Party, Broker } = require('../models');
const { validateBody, listQuery, listLoads, getLoad, addLoadRemark, markDelivered, updateStatus, parseDeliveryDateTime, parseIndiaDate, parseDeliveryDate, createLoad, updateLoad } = require('../controllers/loadController');
const loadRoutes = require('../routes/loadRoutes');
const { authenticateAny } = require('../middleware/auth');

const valid = { lrNumber: 'LR-1001', from: 'Bhiwandi', to: 'Lucknow', packageQuantity: 10, weight: 2.5, weightUnit: 'MT' };

test('accepts a valid load payload', () => assert.deepEqual(validateBody(valid), {}));
test('Load schema defines optional trimmed string memoNumber with no uniqueness requirement', () => {
  const path = Load.schema.path('memoNumber');
  assert.equal(path.instance, 'String');
  assert.equal(path.isRequired, undefined);
  assert.equal(path.options.trim, true);
  assert.equal(path.options.default, '');
  assert.equal(new Load(valid).memoNumber, '');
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

  const withoutMemo = response();
  await createLoad({ body: valid, identity: { id: loadId, accountType: 'admin' } }, withoutMemo, (error) => { throw error; });
  assert.equal(withoutMemo.result().status, 201);
  assert.equal('memoNumber' in persisted, false);
});

test('date-only Load input is stored internally without a client-supplied time', async (t) => {
  let persisted;
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Load, 'create', async (data) => { persisted = data; return data; });
  const req = { body: { ...valid, loadDate: '2026-12-14' }, identity: { id: loadId, accountType: 'admin' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(persisted.status, 'loaded');
  assert.equal(persisted.loadedAt.toISOString(), '2026-12-13T18:30:00.000Z');
  assert.equal('loadDate' in persisted, false);
});

test('Load Date input validates the calendar and is stored at the India date boundary', () => {
  assert.equal(parseIndiaDate('2026-12-14').toISOString(), '2026-12-13T18:30:00.000Z');
  assert.equal(parseIndiaDate('2026-02-30'), null);
  assert.equal(validateBody({ ...valid, loadDate: '2026-02-30' }).loadDate, 'Must be a valid date');
});

function mockPartyScan(t, parties) {
  t.mock.method(Party, 'find', () => ({ select: () => ({ lean: async () => parties }) }));
}

test('verified new Party draft creates a standard Party and stores its real reference and snapshot on Load', async (t) => {
  mockPartyScan(t, []);
  t.mock.method(Load, 'exists', async () => false);
  let createdPartyInput; let loadInput;
  const partyId = '507f1f77bcf86cd799439012';
  t.mock.method(Party, 'create', async (input) => { createdPartyInput = input; return { _id: partyId, companyName: input.companyName.trim() }; });
  t.mock.method(Load, 'create', async (input) => { loadInput = input; return input; });
  const req = { body: { ...valid, consignor: {}, consignorNewParty: { companyName: ' New Sender ', email: ' SENDER@EXAMPLE.COM ', gstin: '', _id: 'attacker', status: 'inactive', createdBy: 'attacker' } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(createdPartyInput.companyName, ' New Sender ');
  assert.equal(createdPartyInput.email, ' SENDER@EXAMPLE.COM ');
  assert.equal(createdPartyInput.gstin, '');
  assert.equal('_id' in createdPartyInput, false);
  assert.equal('status' in createdPartyInput, false);
  assert.deepEqual(loadInput.consignor, { party: partyId, name: 'New Sender' });
  assert.deepEqual(res.result().body.partyResolutions, { consignor: 'created' });
});

test('save-time strong match reuses the existing Party without changing it', async (t) => {
  const existing = { _id: '507f1f77bcf86cd799439013', companyName: 'Existing Co', mobile: '9876543210', gstin: 'GSTIN1' };
  mockPartyScan(t, [existing]);
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Party, 'findById', () => ({ select: () => ({ lean: async () => ({ _id: existing._id, companyName: existing.companyName }) }) }));
  t.mock.method(Party, 'create', async () => assert.fail('Must reuse, not create'));
  let loadInput;
  t.mock.method(Load, 'create', async (input) => { loadInput = input; return input; });
  const req = { body: { ...valid, consignor: {}, consignorNewParty: { companyName: 'Different Draft Name', email: 'new@example.com', mobile: '9876543210', gstin: 'GSTIN1' } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.deepEqual(loadInput.consignor, { party: existing._id, name: existing.companyName });
  assert.deepEqual(res.result().body.partyResolutions, { consignor: 'reused' });
});

test('same strong-identity new draft in both roles creates once and links both snapshots', async (t) => {
  const parties = [];
  mockPartyScan(t, parties);
  t.mock.method(Load, 'exists', async () => false);
  let creations = 0; let loadInput;
  const partyId = '507f1f77bcf86cd799439016';
  t.mock.method(Party, 'create', async (input) => { creations += 1; const party = { _id: partyId, ...input, companyName: input.companyName.trim() }; parties.push(party); return party; });
  t.mock.method(Party, 'findById', () => ({ select: () => ({ lean: async () => ({ _id: partyId, companyName: 'Same Business' }) }) }));
  t.mock.method(Load, 'create', async (input) => { loadInput = input; return input; });
  const draft = { companyName: 'Same Business', email: 'same@example.com', gstin: 'GSTIN-SAME' };
  const req = { body: { ...valid, consignor: {}, consignee: {}, consignorNewParty: draft, consigneeNewParty: { ...draft, email: 'alternate@example.com' } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(creations, 1);
  assert.equal(String(loadInput.consignor.party), partyId);
  assert.equal(String(loadInput.consignee.party), partyId);
  assert.deepEqual(res.result().body.partyResolutions, { consignor: 'created', consignee: 'reused' });
});

test('name-only duplicate blocks new Party creation', async (t) => {
  mockPartyScan(t, [{ _id: '507f1f77bcf86cd799439014', companyName: 'Existing Co', mobile: '', gstin: '' }]);
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Party, 'create', async () => assert.fail('Name-only match must block creation'));
  t.mock.method(Load, 'create', async () => assert.fail('Name-only match must block Load creation'));
  const req = { body: { ...valid, consignor: {}, consignorNewParty: { companyName: ' existing co ', email: 'new@example.com' } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
  assert.equal(res.result().body.error.details.code, 'PARTY_DUPLICATE_CONFLICT');
  assert.equal(res.result().body.error.details.role, 'consignor');
});

test('Load persistence failure rolls back only Parties created by this request', async (t) => {
  mockPartyScan(t, []);
  t.mock.method(Load, 'exists', async () => false);
  const createdId = '507f1f77bcf86cd799439015';
  t.mock.method(Party, 'create', async (input) => ({ _id: createdId, companyName: input.companyName }));
  let deleted;
  t.mock.method(Party, 'deleteOne', async (filter) => { deleted = filter; });
  const loadFailure = new Error('load write failed');
  t.mock.method(Load, 'create', async () => { throw loadFailure; });
  const req = { body: { ...valid, consignor: {}, consignorNewParty: { companyName: 'New Sender', email: 'sender@example.com' } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  let forwarded;
  await createLoad(req, res, (error) => { forwarded = error; });
  assert.equal(forwarded, loadFailure);
  assert.deepEqual(deleted, { _id: createdId });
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

test('New Party creation and Custom Broker snapshot work together without Broker master writes', async (t) => {
  mockPartyScan(t, []);
  t.mock.method(Load, 'exists', async () => false);
  const partyId = '507f1f77bcf86cd799439018';
  t.mock.method(Party, 'create', async (input) => ({ _id: partyId, companyName: input.companyName.trim() }));
  t.mock.method(Broker, 'create', async () => assert.fail('Custom Broker must stay snapshot-only'));
  let persisted;
  t.mock.method(Load, 'create', async (data) => { persisted = data; return data; });
  const req = { body: { ...valid, consignor: {}, consignorNewParty: { companyName: 'New Sender', email: 'sender@example.com' }, customBroker: { name: 'Local Carrier', mobile: '' } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  await createLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(String(persisted.consignor.party), partyId);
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
    consignor: { party: consignorId, name: 'Snapshot Sender' },
    consignee: { party: consigneeId, name: 'Snapshot Receiver' },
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
      broker: brokerId, brokerSnapshot: { name: 'Spoofed Broker' },
      consignor: { party: consignorId, name: 'Spoofed Sender' },
      consignee: { party: consigneeId, name: 'Spoofed Receiver' },
    },
    identity: { id: loadId, accountType: 'admin' },
  };
  const res = response();
  await updateLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(changes.from, 'Origin Updated');
  assert.equal(String(changes.broker), brokerId);
  assert.deepEqual(changes.brokerSnapshot, current.brokerSnapshot);
  assert.deepEqual(changes.consignor, current.consignor);
  assert.deepEqual(changes.consignee, current.consignee);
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

test('failure after two new Party drafts rolls back both request-created records', async (t) => {
  const parties = [];
  mockPartyScan(t, parties);
  t.mock.method(Load, 'exists', async () => false);
  let nextId = 20; const deleted = [];
  t.mock.method(Party, 'create', async (input) => { const party = { _id: `507f1f77bcf86cd7994390${nextId++}`, ...input }; parties.push(party); return party; });
  t.mock.method(Party, 'deleteOne', async (filter) => { deleted.push(filter._id); });
  t.mock.method(Load, 'create', async () => { throw new Error('load write failed'); });
  const req = { body: { ...valid, consignor: {}, consignee: {}, consignorNewParty: { companyName: 'Sender', email: 'sender@example.com' }, consigneeNewParty: { companyName: 'Receiver', email: 'receiver@example.com' } }, identity: { id: loadId, accountType: 'employee' } };
  const res = response();
  await createLoad(req, res, () => {});
  assert.deepEqual(deleted, ['507f1f77bcf86cd799439021', '507f1f77bcf86cd799439020']);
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

test('general Admin Load edit cannot overwrite system-managed operational timestamps', async (t) => {
  const originalLoadedAt = new Date('2026-12-01T04:30:00.000Z');
  const originalUnloadedAt = new Date('2026-12-02T04:30:00.000Z');
  const current = { _id: loadId, status: 'completed', loadedAt: originalLoadedAt, unloadedAt: originalUnloadedAt, history: [] };
  t.mock.method(Load, 'exists', async () => false);
  t.mock.method(Load, 'findById', async () => current);
  let changes;
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, update) => { changes = update; return { ...current, ...update }; });
  const res = response();
  const req = { params: { id: loadId }, body: { ...valid, loadedAt: '2000-01-01T00:00:00Z', unloadedAt: '2000-01-02T00:00:00Z' }, identity: { id: loadId, accountType: 'admin' } };
  await updateLoad(req, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal('loadedAt' in changes, false);
  assert.equal('unloadedAt' in changes, false);
  assert.equal(res.result().body.data.loadedAt, originalLoadedAt);
  assert.equal(res.result().body.data.unloadedAt, originalUnloadedAt);
});

test('E-Way expiry list filter combines with normal Load search filters', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  const query = listQuery({ query: { q: 'LR-10', ewayStatus: 'expiresToday' } }, now);
  assert.ok(query.$or);
  assert.deepEqual(query.ewayBillExpiresAt, { $gte: now, $lt: new Date('2026-12-13T18:30:00.000Z') });
  assert.deepEqual(query.ewayBillNumber, { $exists: true, $nin: ['', null] });
});

test('general Load search includes memoNumber', () => {
  const query = listQuery({ query: { q: 'VHE/26-27/145' } });
  assert.ok(query.$or.some((condition) => condition.memoNumber?.test('VHE/26-27/145')));
  const brokerQuery = listQuery({ query: { q: 'Shree Balaji Transport' } });
  assert.ok(brokerQuery.$or.some((condition) => condition['brokerSnapshot.name']?.test('Shree Balaji Transport')));
  assert.ok(brokerQuery.$or.some((condition) => condition['brokerSnapshot.companyName']?.test('Shree Balaji Transport')));
});

const loadId = '507f1f77bcf86cd799439011';
const loadedAt = new Date('2026-12-14T04:00:00.000Z');
const snapshots = { consignor: { name: 'Sender', party: 'party-1' }, consignee: { name: 'Receiver', party: 'party-2' }, brokerSnapshot: { name: 'Broker', companyName: 'Broker Co' } };
function response() {
  let statusCode = 200; let body;
  return { status(code) { statusCode = code; return this; }, json(value) { body = value; return this; }, result() { return { status: statusCode, body }; } };
}
function mockTransition(t, { status = 'in_transit', accountType = 'admin', updateResult = 'updated' } = {}) {
  const current = { _id: loadId, status, loadedAt, history: [], ...snapshots };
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
  setup.req.body = { deliveryDate: '2026-12-20', deliveryTime: '00:01', unloadedAt: '2000-01-01T00:00:00Z' };
  const res = response();
  await markDelivered(setup.req, res, (error) => { throw error; });
  const result = res.result();
  assert.equal(result.status, 200);
  assert.equal(result.body.data.status, 'completed');
  const recordedDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(result.body.data.unloadedAt);
  assert.equal(recordedDate, '2026-12-20');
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

test('delivery rejects malformed dates and dates earlier than loadedAt', async (t) => {
  const invalid = mockTransition(t);
  invalid.req.body = { deliveryDate: '2026-02-30' };
  const invalidRes = response();
  await markDelivered(invalid.req, invalidRes, (error) => { throw error; });
  assert.equal(invalidRes.result().status, 400);
  assert.equal(invalid.persisted(), undefined);

  const early = mockTransition(t);
  early.req.body = { deliveryDate: '2026-12-13' };
  const earlyRes = response();
  await markDelivered(early.req, earlyRes, (error) => { throw error; });
  assert.equal(earlyRes.result().status, 400);
  assert.equal(early.persisted(), undefined);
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

test('unauthenticated requests are rejected by the Load router authentication middleware', async () => {
  const res = response();
  await authenticateAny({ headers: {} }, res, () => assert.fail('unauthenticated request must not pass'));
  assert.equal(res.result().status, 401);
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
