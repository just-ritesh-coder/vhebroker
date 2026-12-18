const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { Admin, Employee } = require('../models');
const { createEmployee, updateEmployee } = require('../controllers/employeeController');
const { authenticateAny, requireBrokerManagement } = require('../middleware/auth');
const employeeRoutes = require('../routes/employeeRoutes');

function response() { let status = 200; let body; return { status(code) { status = code; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } }; }
function selected(value) { return { select() { return Promise.resolve(value); } }; }
function nextError(error) { if (error) throw error; }

test('new Employee permission defaults to false and Admin may explicitly enable it', async (t) => {
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', () => selected(null));
  const created = [];
  t.mock.method(Employee, 'create', async (data) => {
    created.push(data.canManageBrokers);
    return { ...data, _id: `employee-${created.length}`, toObject() { return this; } };
  });
  const base = { name: 'Selected Employee', username: 'selected.employee', password: 'securepass1' };
  let res = response();
  await createEmployee({ admin: { _id: 'admin-1' }, body: base }, res, nextError);
  assert.equal(res.result().body.data.canManageBrokers, false);
  res = response();
  await createEmployee({ admin: { _id: 'admin-1' }, body: { ...base, username: 'enabled.employee', canManageBrokers: true } }, res, nextError);
  assert.equal(res.result().body.data.canManageBrokers, true);
  assert.deepEqual(created, [false, true]);
});

test('Admin can grant and revoke the server-side Employee Broker permission', async (t) => {
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', () => selected(null));
  const writes = [];
  t.mock.method(Employee, 'findByIdAndUpdate', async (_id, update) => {
    writes.push(update.canManageBrokers);
    return { _id: '507f1f77bcf86cd799439011', name: 'Employee', username: 'employee.one', status: 'active', canManageBrokers: update.canManageBrokers, toObject() { return this; } };
  });
  for (const canManageBrokers of [true, false]) {
    const res = response();
    await updateEmployee({ params: { id: '507f1f77bcf86cd799439011' }, body: { name: 'Employee', username: 'employee.one', canManageBrokers } }, res, nextError);
    assert.equal(res.result().body.data.canManageBrokers, canManageBrokers);
  }
  assert.deepEqual(writes, [true, false]);
  assert.equal(employeeRoutes.stack[0].name, 'authenticateAdmin');
});

test('revoked permission takes effect on an existing token because authorization reloads Employee from MongoDB', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-jwt';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });
  const token = jwt.sign({ id: '507f1f77bcf86cd799439011', accountType: 'employee', tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
  t.mock.method(Employee, 'findById', async () => ({ _id: '507f1f77bcf86cd799439011', status: 'active', canManageBrokers: false, tokenVersion: 0, name: 'Employee', username: 'employee.one' }));
  const req = { headers: { authorization: `Bearer ${token}` } };
  const authResponse = response();
  await authenticateAny(req, authResponse, nextError);
  assert.equal(req.identity.canManageBrokers, false);
  const permissionResponse = response();
  requireBrokerManagement(req, permissionResponse, () => assert.fail('revoked permission was accepted'));
  assert.equal(permissionResponse.result().status, 403);
});

test('only Admin-gated Employee routes can change the explicit permission', () => {
  const employeeUpdateRoute = employeeRoutes.stack.find((layer) => layer.route?.path === '/:id' && layer.route.methods.put);
  assert.ok(employeeUpdateRoute);
  assert.equal(employeeRoutes.stack[0].name, 'authenticateAdmin');
  assert.ok(employeeUpdateRoute.route.stack.some((layer) => layer.name === 'updateEmployee'));
});
