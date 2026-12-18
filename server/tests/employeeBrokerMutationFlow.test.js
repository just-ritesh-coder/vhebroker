const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { Admin, Employee, Broker, Vehicle, EmployeeBrokerUpdateLog, EmployeeBrokerUpdateQuota } = require('../models');
const { updateEmployee } = require('../controllers/employeeController');
const { updateBroker, updateBrokerStatus } = require('../controllers/brokerController');
const { createVehicle } = require('../controllers/vehicleController');
const { authenticateAny, requireAdmin } = require('../middleware/auth');
const brokerRoutes = require('../routes/brokerRoutes');
const vehicleRoutes = require('../routes/vehicleRoutes');

const ids = {
  admin: '507f1f77bcf86cd799439001',
  employeeA: '507f1f77bcf86cd799439011',
  employeeB: '507f1f77bcf86cd799439012',
  normal: '507f1f77bcf86cd799439013',
  brokerX: '507f1f77bcf86cd799439021',
  brokerY: '507f1f77bcf86cd799439022',
};
const pairKey = (employee, broker) => `${employee}:${broker}`;

function response() {
  let statusCode = 200; let body;
  return { status(code) { statusCode = code; return this; }, json(value) { body = value; return this; }, result() { return { statusCode, body }; } };
}

function mockQuery(value) {
  return {
    session() { return this; },
    select() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

function nextAsHttp(res) {
  return (error) => { if (error) res.status(error.statusCode || 500).json({ success: false, error: { message: error.message, statusCode: error.statusCode || 500 } }); };
}

test('selected Employee permission and all three allowed mutation APIs work end-to-end with isolated models', async (t) => {
  const employees = new Map([
    [ids.employeeA, { _id: ids.employeeA, name: 'Employee A', username: 'employee.a', status: 'active', tokenVersion: 0, canManageBrokers: false }],
    [ids.employeeB, { _id: ids.employeeB, name: 'Employee B', username: 'employee.b', status: 'active', tokenVersion: 0, canManageBrokers: true }],
    [ids.normal, { _id: ids.normal, name: 'Normal Employee', username: 'normal.employee', status: 'active', tokenVersion: 0, canManageBrokers: false }],
  ]);
  const brokers = new Map([
    [ids.brokerX, { _id: ids.brokerX, name: 'Broker X', companyName: 'Broker X Ltd', mobile: '9876543210', status: 'active', isArchived: false, routes: [], vehicleCapabilities: [], async save() { return this; }, toObject() { return this; } }],
    [ids.brokerY, { _id: ids.brokerY, name: 'Broker Y', companyName: 'Broker Y Ltd', mobile: '9876543211', status: 'active', isArchived: false, routes: [], vehicleCapabilities: [], async save() { return this; }, toObject() { return this; } }],
  ]);
  const quotas = new Map();
  const audit = [];
  const vehicles = [];
  let transactionQueue = Promise.resolve();

  t.mock.method(Admin, 'findOne', () => ({ select: async () => null }));
  t.mock.method(Employee, 'findOne', () => ({ select: async () => null }));
  t.mock.method(Employee, 'findById', (id) => mockQuery(employees.get(String(id)) || null));
  t.mock.method(Employee, 'findByIdAndUpdate', async (id, update) => {
    const employee = employees.get(String(id));
    if (!employee) return null;
    Object.assign(employee, update);
    return employee;
  });
  t.mock.method(Broker, 'findById', async (id) => brokers.get(String(id)) || null);
  t.mock.method(Broker, 'findOne', async () => null);
  t.mock.method(Vehicle.prototype, 'save', async function saveVehicle(options) {
    assert.ok(options?.session, 'Employee Vehicle creation must use the quota transaction session');
    vehicles.push(this);
    return this;
  });
  t.mock.method(Vehicle.prototype, 'populate', async function populateVehicle() { return this; });

  t.mock.method(EmployeeBrokerUpdateQuota, 'findOne', (filter) => ({
    lean: async () => {
      const used = quotas.get(pairKey(String(filter.employee), String(filter.broker)));
      return used === undefined ? null : { used };
    },
  }));
  t.mock.method(EmployeeBrokerUpdateQuota, 'updateOne', async (filter, update) => {
    const key = pairKey(String(filter.employee), String(filter.broker));
    if (!quotas.has(key)) quotas.set(key, update.$setOnInsert.used);
    return { acknowledged: true };
  });
  t.mock.method(EmployeeBrokerUpdateQuota, 'findOneAndUpdate', async (filter, update) => {
    const key = pairKey(String(filter.employee), String(filter.broker));
    const used = quotas.get(key) || 0;
    if (used >= filter.used.$lt) return null;
    quotas.set(key, used + update.$inc.used);
    return { used: used + update.$inc.used };
  });
  t.mock.method(EmployeeBrokerUpdateLog, 'countDocuments', async (filter) => audit.filter((entry) =>
    String(entry.employee) === String(filter.employee) && String(entry.broker) === String(filter.broker)
  ).length);
  t.mock.method(EmployeeBrokerUpdateLog, 'create', async (entries) => { audit.push(...entries); return entries; });
  t.mock.method(mongoose, 'startSession', async () => ({
    async withTransaction(callback) {
      const previous = transactionQueue;
      let release;
      transactionQueue = new Promise((resolve) => { release = resolve; });
      await previous;
      const quotaSnapshot = new Map(quotas);
      const auditLength = audit.length;
      const vehicleLength = vehicles.length;
      const brokerSnapshot = new Map([...brokers].map(([id, broker]) => [id, { ...broker }]));
      try { return await callback(); }
      catch (error) {
        quotas.clear(); quotaSnapshot.forEach((value, key) => quotas.set(key, value));
        audit.length = auditLength;
        vehicles.length = vehicleLength;
        brokerSnapshot.forEach((broker, id) => Object.assign(brokers.get(id), broker));
        throw error;
      } finally { release(); }
    },
    async endSession() {},
  }));

  const employeeUpdateRes = response();
  await updateEmployee({
    params: { id: ids.employeeA },
    admin: { _id: ids.admin },
    body: { name: 'Employee A', username: 'employee.a', canManageBrokers: true },
  }, employeeUpdateRes, nextAsHttp(employeeUpdateRes));
  assert.equal(employeeUpdateRes.result().statusCode, 200);
  assert.equal(employees.get(ids.employeeA).canManageBrokers, true, 'permission is persisted on the Employee record');

  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-test-secret-with-at-least-thirty-two-chars';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });
  const existingSession = jwt.sign({ id: ids.employeeA, accountType: 'employee', tokenVersion: 0 }, process.env.JWT_SECRET);
  const authenticatedRequest = { headers: { authorization: `Bearer ${existingSession}` } };
  const authenticatedResponse = response();
  let authenticated = false;
  await authenticateAny(authenticatedRequest, authenticatedResponse, () => { authenticated = true; });
  assert.equal(authenticated, true);
  assert.equal(authenticatedRequest.identity.canManageBrokers, true);

  const deniedActions = [
    [brokerRoutes, '/:id', 'put'],
    [vehicleRoutes, '/', 'post'],
    [brokerRoutes, '/:id/status', 'patch'],
  ];
  for (const [router, path, method] of deniedActions) {
    const route = router.stack.find((layer) => layer.route?.path === path && layer.route.methods[method]).route;
    const gate = route.stack.find((layer) => layer.name === 'requireBrokerManagement').handle;
    const res = response();
    gate({ employee: employees.get(ids.normal) }, res, () => assert.fail(`normal Employee passed ${method.toUpperCase()} ${path}`));
    assert.equal(res.result().statusCode, 403);
  }
  for (const [router, path, method] of deniedActions) {
    const route = router.stack.find((layer) => layer.route?.path === path && layer.route.methods[method]).route;
    const gate = route.stack.find((layer) => layer.name === 'requireBrokerManagement').handle;
    let allowed = false;
    gate({ employee: employees.get(ids.employeeA) }, response(), () => { allowed = true; });
    assert.equal(allowed, true, `${method.toUpperCase()} ${path} gate accepts the selected Employee`);
  }
  assert.equal(quotas.size, 0, 'denied requests do not initialize or consume a quota');

  const reqFor = (employeeId, brokerId, body) => ({ employee: employees.get(employeeId), params: { id: brokerId }, body });
  const run = async (handler, request) => {
    const res = response();
    await handler(request, res, nextAsHttp(res));
    return res.result();
  };
  const brokerX = brokers.get(ids.brokerX);

  let outcome = await run(updateBroker, reqFor(ids.employeeA, ids.brokerX, { companyName: 'Broker X Edited', mobile: brokerX.mobile }));
  assert.equal(outcome.statusCode, 200, outcome.body?.error?.message);
  assert.equal(outcome.body.updatesRemaining, 2);

  outcome = await run(createVehicle, reqFor(ids.employeeA, ids.brokerX, { broker: ids.brokerX, vehicleType: 'Truck', capacityTons: 15 }));
  assert.equal(outcome.statusCode, 201, outcome.body?.error?.message);
  assert.equal(outcome.body.updatesRemaining, 1);

  outcome = await run(updateBrokerStatus, reqFor(ids.employeeA, ids.brokerX, { status: 'inactive' }));
  assert.equal(outcome.statusCode, 200, outcome.body?.error?.message);
  assert.equal(outcome.body.updatesRemaining, 0);

  outcome = await run(updateBrokerStatus, reqFor(ids.employeeA, ids.brokerX, { status: 'active' }));
  assert.equal(outcome.statusCode, 403);
  assert.match(outcome.body.error.message, /maximum of 3 updates/i);
  assert.equal(quotas.get(pairKey(ids.employeeA, ids.brokerX)), 3);

  outcome = await run(createVehicle, reqFor(ids.employeeA, ids.brokerY, { broker: ids.brokerY, vehicleType: 'Truck', capacityTons: 15 }));
  assert.equal(outcome.statusCode, 201);
  assert.equal(outcome.body.updatesRemaining, 2);

  outcome = await run(updateBrokerStatus, reqFor(ids.employeeA, ids.brokerY, { status: 'active' }));
  assert.equal(outcome.statusCode, 200, outcome.body?.error?.message);
  assert.equal(outcome.body.updatesRemaining, 1);

  outcome = await run(updateBroker, reqFor(ids.employeeB, ids.brokerX, { companyName: 'Broker X edited by B', mobile: brokerX.mobile }));
  assert.equal(outcome.statusCode, 200);
  assert.equal(outcome.body.updatesRemaining, 2);

  const adminRes = await run(updateBrokerStatus, { admin: { _id: ids.admin }, params: { id: ids.brokerX }, body: { status: 'active' } });
  assert.equal(adminRes.statusCode, 200);
  assert.equal(quotas.get(pairKey(ids.employeeA, ids.brokerX)), 3, 'Admin update does not alter Employee usage');

  assert.deepEqual(audit.filter((entry) => String(entry.employee) === ids.employeeA && String(entry.broker) === ids.brokerX).map((entry) => entry.action), ['broker_edit', 'vehicle_add', 'deactivate']);
  assert.equal(vehicles.length, 2);
  const permanentBrokerDelete = brokerRoutes.stack.find((layer) => layer.route?.path === '/:id/permanent' && layer.route.methods.delete).route.stack.at(-2).handle;
  const permanentPartyDeleteRemainsAdminGated = requireAdmin;
  for (const guard of [permanentBrokerDelete, permanentPartyDeleteRemainsAdminGated]) {
    const res = response();
    guard({ employee: employees.get(ids.employeeA) }, res, () => assert.fail('Broker-enabled Employee passed an Admin-only destructive gate'));
    assert.equal(res.result().statusCode, 403);
  }
  const vehicleDeleteRoute = vehicleRoutes.stack.find((layer) => layer.route?.path === '/:id' && layer.route.methods.delete);
  assert.equal(vehicleDeleteRoute.route.stack.at(-2).name, 'requireAdmin', 'Vehicle deletion remains Admin-only');
});
