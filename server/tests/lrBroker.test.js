const test = require('node:test');
const assert = require('node:assert/strict');
const { LRBroker, Broker, Vehicle, EmployeeBrokerUpdateLog, EmployeeBrokerUpdateQuota, Load } = require('../models');
const { listLRBrokers, normalizeName } = require('../controllers/lrBrokerController');

test('LRBroker is a lightweight separate model with normalized unique-name identity', () => {
  assert.equal(LRBroker.modelName, 'LRBroker');
  assert.equal(LRBroker.collection.collectionName, 'lrbrokers');
  assert.equal(normalizeName('  ABC   Transport '), 'abc transport');
  assert.equal(LRBroker.schema.path('normalizedName').options.required, true);
  assert.equal(LRBroker.schema.path('contactNumber').options.default, '');
  for (const field of ['companyName', 'gstin', 'routes', 'vehicleTypes', 'capacityTons', 'status', 'canManageBrokers']) assert.equal(LRBroker.schema.path(field), undefined);
});

test('LRBroker partial search matches normalized lowercase text and returns only name/contact', async (t) => {
  let filter;
  t.mock.method(LRBroker, 'find', (query) => {
    filter = query;
    return { select: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ lean: async () => [{ name: 'SHARMA TRANSPORT', contactNumber: '9876543210' }] }) }) }) }) };
  });
  t.mock.method(LRBroker, 'countDocuments', async () => 1);
  const res = { json(body) { this.body = body; return this; } };
  await listLRBrokers({ query: { q: '  SHA ', limit: '8' } }, res, (error) => { throw error; });
  assert.equal(filter.normalizedName.test('sharma transport'), true);
  assert.deepEqual(res.body.data.brokers[0], { name: 'SHARMA TRANSPORT', contactNumber: '9876543210' });
});

test('LRBroker is isolated from Main Broker, Vehicles, and Employee quota/log collections', () => {
  assert.notEqual(LRBroker.collection, Broker.collection);
  assert.notEqual(LRBroker.collection, Vehicle.collection);
  assert.notEqual(LRBroker.collection, EmployeeBrokerUpdateLog.collection);
  assert.notEqual(LRBroker.collection, EmployeeBrokerUpdateQuota.collection);
  assert.equal(Load.schema.path('brokerSnapshot.name').instance, 'String');
  assert.equal(Load.schema.path('brokerSnapshot.mobile').instance, 'String');
});

test('LRBroker list route permits normal authenticated Load users without management permission and has no mutations', () => {
  const router = require('../routes/lrBrokerRoutes');
  const routes = router.stack.filter((layer) => layer.route);
  assert.deepEqual(routes.map((layer) => `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`), ['GET /']);
  assert.equal(router.stack.some((layer) => layer.name === 'authenticateAny'), true);
  assert.equal(router.stack.some((layer) => /BrokerManagement|requireBroker/i.test(layer.name)), false);
});
