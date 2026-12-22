const test = require('node:test');
const assert = require('node:assert/strict');
const { Broker, Party, Vehicle, Load, ProposalEmailLog } = require('../models');
const { permanentlyDeleteBroker } = require('../controllers/brokerController');
const { permanentlyDeleteParty } = require('../controllers/partyController');
const { authenticateAny, requireAdmin } = require('../middleware/auth');

const id = '507f1f77bcf86cd799439011';

function response() {
  let status = 200;
  let body;
  return { status(code) { status = code; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } };
}

function nextError(error) { if (error) throw error; }

test('permanent delete routes require admin; unauthenticated and employee requests are rejected', async () => {
  let res = response();
  await authenticateAny({ headers: {} }, res, nextError);
  assert.equal(res.result().status, 401);

  res = response();
  requireAdmin({ employee: { _id: 'employee-1' }, query: { force: 'true' }, body: { confirmation: 'DELETE' } }, res, () => assert.fail('employee passed force-delete admin gate'));
  assert.equal(res.result().status, 403);

  let allowed = false;
  requireAdmin({ admin: { _id: 'admin-1' } }, response(), () => { allowed = true; });
  assert.equal(allowed, true);
});

test('permanent-delete endpoints keep requireAdmin before the controller', () => {
  const brokerRoutes = require('../routes/brokerRoutes');
  const partyRoutes = require('../routes/partyRoutes');
  for (const routes of [brokerRoutes, partyRoutes]) {
    const entry = routes.stack.find((item) => item.route?.path === '/:id/permanent' && item.route.methods.delete);
    assert.ok(entry);
    assert.equal(entry.route.stack.at(-2).name, 'requireAdmin');
  }
});

test('Admin permanently deletes an unused Broker without touching other records', async (t) => {
  const broker = { _id: id };
  t.mock.method(Broker, 'findById', async () => broker);
  t.mock.method(Vehicle, 'countDocuments', async (query) => { assert.equal(String(query.broker), id); return 0; });
  t.mock.method(Load, 'countDocuments', async (query) => {
    assert.deepEqual(query.$or.map((entry) => Object.keys(entry)[0]), ['broker', 'brokerSnapshot.broker']);
    return 0;
  });
  let deleteFilter;
  t.mock.method(Broker, 'findOneAndDelete', async (filter) => { deleteFilter = filter; return broker; });

  const res = response();
  await permanentlyDeleteBroker({ params: { id } }, res, nextError);
  assert.equal(res.result().status, 200);
  assert.deepEqual(deleteFilter, { _id: id });
  assert.equal(res.result().body.success, true);
});

test('Broker linked to Vehicle capability records or historical Loads is blocked with counts and no mutation', async (t) => {
  const broker = { _id: id };
  t.mock.method(Broker, 'findById', async () => broker);
  t.mock.method(Vehicle, 'countDocuments', async () => 2);
  t.mock.method(Load, 'countDocuments', async () => 3);
  t.mock.method(Broker, 'findOneAndDelete', () => assert.fail('linked Broker must not be deleted'));

  const res = response();
  await permanentlyDeleteBroker({ params: { id } }, res, nextError);
  assert.equal(res.result().status, 409);
  assert.deepEqual(res.result().body.error.details.dependencies, [
    { type: 'Loads / LRs', count: 3 },
    { type: 'Vehicle capability records', count: 2 },
  ]);
});

test('force-delete removes only Broker-owned Vehicles before deleting the Broker and leaves Load history untouched', async (t) => {
  const broker = { _id: id, routes: [{ from: 'A', to: 'B' }], vehicleCapabilities: [{ vehicleType: 'Truck' }] };
  const order = [];
  t.mock.method(Broker, 'findById', async () => broker);
  t.mock.method(Vehicle, 'countDocuments', () => assert.fail('Force delete does not use the non-force blocker'));
  t.mock.method(Vehicle, 'deleteMany', async (query) => { order.push('vehicles'); assert.deepEqual(query, { broker: id }); return { deletedCount: 2 }; });
  t.mock.method(Load, 'countDocuments', () => assert.fail('Force delete must not block on or mutate Loads'));
  t.mock.method(Broker, 'findOneAndDelete', async (filter) => { order.push('broker'); assert.deepEqual(filter, { _id: id }); return broker; });

  const res = response();
  await permanentlyDeleteBroker({ params: { id }, query: { force: 'true' } }, res, nextError);
  assert.equal(res.result().status, 200);
  assert.deepEqual(order, ['vehicles', 'broker']);
  assert.deepEqual(broker.routes, [{ from: 'A', to: 'B' }]);
  assert.deepEqual(broker.vehicleCapabilities, [{ vehicleType: 'Truck' }]);
});

test('force-delete reports partial Broker cleanup if the master delete fails after Vehicle cleanup', async (t) => {
  t.mock.method(Broker, 'findById', async () => ({ _id: id }));
  t.mock.method(Vehicle, 'deleteMany', async (query) => { assert.deepEqual(query, { broker: id }); return { deletedCount: 1 }; });
  t.mock.method(Broker, 'findOneAndDelete', async () => { throw new Error('write unavailable'); });
  const res = response();
  await permanentlyDeleteBroker({ params: { id }, query: { force: 'true' } }, res, nextError);
  assert.equal(res.result().status, 500);
  assert.match(res.result().body.error.message, /Vehicle capability records were removed.*Broker remains.*retry/i);
});

test('Broker deletion handles malformed, missing and repeated deletion safely', async (t) => {
  let res = response();
  await permanentlyDeleteBroker({ params: { id: 'bad-id' } }, res, nextError);
  assert.equal(res.result().status, 400);

  t.mock.method(Broker, 'findById', async () => null);
  res = response();
  await permanentlyDeleteBroker({ params: { id } }, res, nextError);
  assert.equal(res.result().status, 404);
});

test('Admin permanently deletes a Party with no Load or proposal history', async (t) => {
  const party = { _id: id };
  t.mock.method(Party, 'findById', async () => party);
  t.mock.method(Load, 'countDocuments', async (query) => {
    assert.deepEqual(query.$or.map((entry) => Object.keys(entry)[0]), ['consignor.party', 'consignee.party', 'consignors.party', 'consignees.party']);
    return 0;
  });
  t.mock.method(ProposalEmailLog, 'countDocuments', async (query) => { assert.equal(String(query.party), id); return 0; });
  let deleteFilter;
  t.mock.method(Party, 'findOneAndDelete', async (filter) => { deleteFilter = filter; return party; });

  const res = response();
  await permanentlyDeleteParty({ params: { id } }, res, nextError);
  assert.equal(res.result().status, 200);
  assert.deepEqual(deleteFilter, { _id: id });
});

test('force-delete removes a referenced Party master only and leaves Loads and email logs untouched', async (t) => {
  const party = { _id: id, companyName: 'Historical Party' };
  t.mock.method(Party, 'findById', async () => party);
  t.mock.method(Load, 'countDocuments', () => assert.fail('Force delete does not inspect or mutate Load history'));
  t.mock.method(ProposalEmailLog, 'countDocuments', () => assert.fail('Force delete does not inspect or mutate proposal history'));
  let deleteFilter;
  t.mock.method(Party, 'findOneAndDelete', async (filter) => { deleteFilter = filter; return party; });

  const res = response();
  await permanentlyDeleteParty({ params: { id }, query: { force: 'true' } }, res, nextError);
  assert.equal(res.result().status, 200);
  assert.deepEqual(deleteFilter, { _id: id });
  assert.equal(res.result().body.success, true);
});

test('DELETE text alone is not force intent for either entity', async (t) => {
  const broker = { _id: id };
  const party = { _id: id };
  t.mock.method(Broker, 'findById', async () => broker);
  t.mock.method(Party, 'findById', async () => party);
  t.mock.method(Vehicle, 'countDocuments', async () => 0);
  t.mock.method(Load, 'countDocuments', async () => 1);
  t.mock.method(ProposalEmailLog, 'countDocuments', async () => 1);
  t.mock.method(Broker, 'findOneAndDelete', () => assert.fail('Body confirmation must not bypass Broker dependencies'));
  t.mock.method(Party, 'findOneAndDelete', () => assert.fail('Body confirmation must not bypass Party dependencies'));
  t.mock.method(Vehicle, 'deleteMany', () => assert.fail('Body confirmation must not trigger Vehicle cleanup'));

  const brokerRes = response();
  await permanentlyDeleteBroker({ params: { id }, query: {}, body: { confirmation: 'DELETE' } }, brokerRes, nextError);
  assert.equal(brokerRes.result().status, 409);
  const partyRes = response();
  await permanentlyDeleteParty({ params: { id }, query: {}, body: { confirmation: 'DELETE' } }, partyRes, nextError);
  assert.equal(partyRes.result().status, 409);
});

for (const history of [
  { label: 'consignor Load', loads: 1, logs: 0 },
  { label: 'consignee Load', loads: 2, logs: 0 },
  { label: 'proposal email log', loads: 0, logs: 4 },
  { label: 'Load and proposal history', loads: 2, logs: 4 },
]) {
  test(`Party deletion is blocked when ${history.label} exists and preserves history`, async (t) => {
    const party = { _id: id };
    t.mock.method(Party, 'findById', async () => party);
    t.mock.method(Load, 'countDocuments', async () => history.loads);
    t.mock.method(ProposalEmailLog, 'countDocuments', async () => history.logs);
    t.mock.method(Party, 'findOneAndDelete', () => assert.fail('linked Party must not be deleted'));

    const res = response();
    await permanentlyDeleteParty({ params: { id } }, res, nextError);
    assert.equal(res.result().status, 409);
    assert.deepEqual(res.result().body.error.details.dependencies, [
      ...(history.loads ? [{ type: 'Loads / LRs', count: history.loads }] : []),
      ...(history.logs ? [{ type: 'Proposal email history', count: history.logs }] : []),
    ]);
  });
}

test('Party deletion handles malformed, missing and repeated deletion safely', async (t) => {
  let res = response();
  await permanentlyDeleteParty({ params: { id: 'bad-id' } }, res, nextError);
  assert.equal(res.result().status, 400);

  t.mock.method(Party, 'findById', async () => null);
  res = response();
  await permanentlyDeleteParty({ params: { id } }, res, nextError);
  assert.equal(res.result().status, 404);
});
