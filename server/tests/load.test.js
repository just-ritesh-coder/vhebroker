const test = require('node:test');
const assert = require('node:assert/strict');
const { Load } = require('../models');
const { validateBody, listQuery, getLoad, addLoadRemark, markDelivered, updateStatus, parseDeliveryDateTime } = require('../controllers/loadController');
const loadRoutes = require('../routes/loadRoutes');
const { authenticateAny } = require('../middleware/auth');

const valid = { lrNumber: 'LR-1001', from: 'Bhiwandi', to: 'Lucknow', packageQuantity: 10, weight: 2.5, weightUnit: 'MT' };

test('accepts a valid load payload', () => assert.deepEqual(validateBody(valid), {}));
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

test('E-Way expiry list filter combines with normal Load search filters', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  const query = listQuery({ query: { q: 'LR-10', ewayStatus: 'expiresToday' } }, now);
  assert.ok(query.$or);
  assert.deepEqual(query.ewayBillExpiresAt, { $gte: now, $lt: new Date('2026-12-13T18:30:00.000Z') });
  assert.deepEqual(query.ewayBillNumber, { $exists: true, $nin: ['', null] });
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
  setup.req.body = { deliveryDate: '2026-12-14', deliveryTime: '11:00' };
  const res = response();
  await markDelivered(setup.req, res, (error) => { throw error; });
  const result = res.result();
  assert.equal(result.status, 200);
  assert.equal(result.body.data.status, 'completed');
  assert.equal(result.body.data.unloadedAt.toISOString(), '2026-12-14T05:30:00.000Z');
  const event = result.body.data.history.at(-1);
  assert.equal(event.event, 'completed');
  assert.equal(event.newStatus, 'completed');
  assert.equal(event.user, `${accountType}-1`);
  assert.equal(event.accountType, accountType);
  assert.equal(event.at.toISOString(), '2026-12-14T05:30:00.000Z');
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

test('delivery rejects malformed timestamps and delivery earlier than loadedAt', async (t) => {
  const invalid = mockTransition(t);
  invalid.req.body = { unloadedAt: 'not-a-date' };
  const invalidRes = response();
  await markDelivered(invalid.req, invalidRes, (error) => { throw error; });
  assert.equal(invalidRes.result().status, 400);
  assert.equal(invalid.persisted(), undefined);

  const early = mockTransition(t);
  early.req.body = { unloadedAt: '2026-12-14T09:29:00+05:30' };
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
  setup.req.body = { deliveryDate: '2026-12-14', deliveryTime: '11:00' };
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

test('remark route requires shared authentication and does not relax Employee edit restrictions', () => {
  const remarkRoute = loadRoutes.stack.find((entry) => entry.route?.path === '/:id/remarks' && entry.route.methods.post);
  assert.ok(remarkRoute);
  assert.equal(remarkRoute.route.stack[0].name, 'addLoadRemark');
  assert.ok(loadRoutes.stack.some((entry) => entry.name === 'authenticateAny'));
  assert.equal(loadRoutes.stack.some((entry) => entry.route?.path === '/:id/remarks' && (entry.route.methods.patch || entry.route.methods.delete)), false);
  const editRoute = loadRoutes.stack.find((entry) => entry.route?.path === '/:id' && entry.route.methods.patch);
  assert.ok(editRoute.route.stack.some((entry) => entry.name === 'requireAdmin'));
});
