const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Admin, Employee } = require('../models');
const { login } = require('../controllers/authController');
const { authenticateAdmin, authenticateAny } = require('../middleware/auth');

process.env.JWT_SECRET = 'employee-auth-test-secret-with-more-than-32-chars';
process.env.JWT_EXPIRES_IN = '1h';

function response() {
  let status = 200;
  let body;
  return { status(code) { status = code; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } };
}

function selected(value) { return { select() { return Promise.resolve(value); } }; }

test('employee valid login returns an employee identity token', async (t) => {
  const employee = { _id: 'employee-1', name: 'Test Employee', username: 'test.employee', email: 'employee@example.com', status: 'active', passwordHash: bcrypt.hashSync('correct-password', 4), lastLoginAt: null, async save() {} };
  t.mock.method(Employee, 'findOne', () => selected(employee));
  const res = response();
  await login({ body: { accountType: 'employee', identifier: 'test.employee', password: 'correct-password' } }, res, (error) => { throw error; });
  const result = res.result();
  assert.equal(result.status, 200);
  assert.equal(result.body.user.accountType, 'employee');
  assert.equal(jwt.verify(result.body.token, process.env.JWT_SECRET).accountType, 'employee');
  assert.equal(result.body.user.name, 'Test Employee');
});

test('employee wrong, unknown and inactive credentials are rejected generically', async (t) => {
  const inactive = { _id: 'employee-2', username: 'inactive', email: 'inactive@example.com', status: 'inactive', passwordHash: bcrypt.hashSync('correct-password', 4) };
  t.mock.method(Employee, 'findOne', () => selected(inactive));
  let res = response();
  await login({ body: { accountType: 'employee', identifier: 'inactive', password: 'correct-password' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 401);
  assert.equal(res.result().body.error.message, 'Invalid email or password');
  t.mock.method(Employee, 'findOne', () => selected(null));
  res = response();
  await login({ body: { accountType: 'employee', identifier: 'missing', password: 'wrong' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 401);
  assert.equal(res.result().body.error.message, 'Invalid email or password');
});

test('existing admin login keeps admin response and identity', async (t) => {
  const admin = { _id: 'admin-1', name: 'Test Admin', email: 'admin@example.com', role: 'admin', isActive: true, passwordHash: bcrypt.hashSync('correct-password', 4), lastLoginAt: null, async save() {} };
  t.mock.method(Admin, 'findOne', () => selected(admin));
  const res = response();
  await login({ body: { email: 'admin@example.com', password: 'correct-password' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(res.result().body.admin.email, 'admin@example.com');
  assert.equal(res.result().body.user.accountType, 'admin');
});

test('employee token cannot access admin-only APIs', async () => {
  const req = { headers: { authorization: `Bearer ${jwt.sign({ id: 'employee-1', accountType: 'employee' }, process.env.JWT_SECRET)}` } };
  const res = response();
  let nextCalled = false;
  await authenticateAdmin(req, res, () => { nextCalled = true; });
  assert.equal(res.result().status, 403);
  assert.equal(nextCalled, false);
});

test('inactive employee session is rejected by unified session middleware', async (t) => {
  t.mock.method(Employee, 'findById', async () => ({ _id: 'employee-1', name: 'Inactive', username: 'inactive', status: 'inactive' }));
  const req = { headers: { authorization: `Bearer ${jwt.sign({ id: 'employee-1', accountType: 'employee' }, process.env.JWT_SECRET)}` } };
  const res = response();
  await authenticateAny(req, res, () => assert.fail('inactive employee must not authenticate'));
  assert.equal(res.result().status, 401);
});

test('expired employee token is rejected', async () => {
  const token = jwt.sign({ id: 'employee-1', accountType: 'employee' }, process.env.JWT_SECRET, { expiresIn: -1 });
  const res = response();
  await authenticateAny({ headers: { authorization: `Bearer ${token}` } }, res, () => assert.fail('expired token must not authenticate'));
  assert.equal(res.result().status, 401);
});
