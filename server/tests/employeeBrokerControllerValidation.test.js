const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { Broker } = require('../models');
const { updateBroker, updateBrokerStatus } = require('../controllers/brokerController');
const { createVehicle } = require('../controllers/vehicleController');

const brokerId = '507f1f77bcf86cd799439021';
function response() { let status = 200; let body; return { status(code) { status = code; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } }; }
function nextError(error) { if (error) throw error; }

test('invalid Broker edit is rejected before starting a quota transaction', async (t) => {
  t.mock.method(Broker, 'findById', async () => ({ _id: brokerId, mobile: '9876543210', isArchived: false, routes: [] }));
  t.mock.method(mongoose, 'startSession', () => assert.fail('validation failure must not reserve an update'));
  const res = response();
  await updateBroker({ params: { id: brokerId }, employee: { _id: '507f1f77bcf86cd799439011' }, body: { companyName: '', mobile: 'bad' } }, res, nextError);
  assert.equal(res.result().status, 400);
});

test('Employee cannot change Broker status through the counted Edit Broker endpoint', async () => {
  const res = response();
  await updateBroker({ params: { id: brokerId }, employee: { _id: '507f1f77bcf86cd799439011' }, body: { companyName: 'Company', mobile: '9876543210', status: 'inactive' } }, res, nextError);
  assert.equal(res.result().status, 403);
});

test('invalid Vehicle data is rejected before reserving an Employee Broker update', async (t) => {
  t.mock.method(Broker, 'findById', async () => ({ _id: brokerId, isArchived: false, routes: [], companyName: 'Company' }));
  t.mock.method(mongoose, 'startSession', () => assert.fail('validation failure must not reserve an update'));
  const res = response();
  await createVehicle({ employee: { _id: '507f1f77bcf86cd799439011' }, body: { broker: brokerId, vehicleType: 'Truck', capacityTons: 0 } }, res, nextError);
  assert.equal(res.result().status, 400);
});
