const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Admin, Employee } = require('../models');
const { login, updateAdminCredentials } = require('../controllers/authController');
const { authenticateAdmin } = require('../middleware/auth');

process.env.JWT_SECRET = 'admin-credentials-test-secret-with-more-than-32-chars';
process.env.JWT_EXPIRES_IN = '1h';

function response() {
  let status = 200;
  let body;
  return { status(code) { status = code; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } };
}

function selected(value) { return { select() { return Promise.resolve(value); } }; }
function setModelQuery(t, model, method, handler) { t.mock.method(model, method, handler); }
function adminRecord(overrides = {}) {
  return {
    _id: 'admin-1', name: 'Test Admin', email: 'admin@example.com', username: undefined,
    role: 'admin', isActive: true, passwordHash: bcrypt.hashSync('CurrentPass1', 4),
    lastLoginAt: null, async save() {}, ...overrides,
  };
}
async function performLogin(body) {
  const res = response();
  await login({ body }, res, (error) => { throw error; });
  return res.result();
}
async function performCredentialUpdate(t, admin, body, employeeMatch = null, adminMatch = null) {
  setModelQuery(t, Admin, 'findById', () => selected(admin));
  setModelQuery(t, Admin, 'findOne', () => selected(adminMatch));
  setModelQuery(t, Employee, 'findOne', () => selected(employeeMatch));
  const res = response();
  await updateAdminCredentials({ admin, body }, res, (error) => { throw error; });
  return res.result();
}

test('legacy Admin email login and Admin records without username remain compatible', async (t) => {
  const admin = adminRecord();
  setModelQuery(t, Admin, 'findOne', (query) => {
    assert.deepEqual(query, { email: 'admin@example.com' });
    return selected(admin);
  });
  const result = await performLogin({ email: 'admin@example.com', password: 'CurrentPass1' });
  assert.equal(result.status, 200);
  assert.equal(result.body.user.username, '');
  assert.equal(jwt.verify(result.body.token, process.env.JWT_SECRET).accountType, 'admin');
});

test('Admin login accepts normalized username and signs an Admin token', async (t) => {
  const admin = adminRecord({ username: 'veerhanuman' });
  setModelQuery(t, Admin, 'findOne', (query) => {
    assert.deepEqual(query, { username: 'veerhanuman' });
    return selected(admin);
  });
  const result = await performLogin({ accountType: 'admin', identifier: ' VeerHanuman ', password: 'CurrentPass1' });
  assert.equal(result.status, 200);
  assert.equal(result.body.user.username, 'veerhanuman');
  assert.equal(jwt.verify(result.body.token, process.env.JWT_SECRET).accountType, 'admin');
});

test('invalid Admin username/password and malformed username are rejected', async (t) => {
  setModelQuery(t, Admin, 'findOne', () => selected(null));
  let result = await performLogin({ accountType: 'admin', identifier: 'unknown.user', password: 'wrong' });
  assert.equal(result.status, 401);
  assert.equal(result.body.error.message, 'Invalid username/email or password');
  result = await performLogin({ accountType: 'admin', identifier: 'x', password: 'wrong' });
  assert.equal(result.status, 400);
});

test('credential change normalizes username and returns no password material', async (t) => {
  const admin = adminRecord();
  const result = await performCredentialUpdate(t, admin, { currentPassword: 'CurrentPass1', username: '  VeerHanuman  ' });
  assert.equal(result.status, 200);
  assert.equal(admin.username, 'veerhanuman');
  assert.equal(result.body.user.username, 'veerhanuman');
  assert.equal(JSON.stringify(result.body).includes('passwordHash'), false);
  assert.equal(JSON.stringify(result.body).includes(admin.passwordHash), false);
});

test('wrong current password blocks credential change', async (t) => {
  const admin = adminRecord();
  const result = await performCredentialUpdate(t, admin, { currentPassword: 'WrongPass1', username: 'newadmin' });
  assert.equal(result.status, 401);
  assert.equal(result.body.error.code, 'INVALID_CURRENT_PASSWORD');
  assert.equal(admin.username, undefined);
});

test('duplicate Admin and Employee usernames are rejected', async (t) => {
  let result = await performCredentialUpdate(t, adminRecord(), { currentPassword: 'CurrentPass1', username: 'existing.admin' }, null, { _id: 'other-admin' });
  assert.equal(result.status, 409);
  result = await performCredentialUpdate(t, adminRecord(), { currentPassword: 'CurrentPass1', username: 'existing.employee' }, { _id: 'employee-1' });
  assert.equal(result.status, 409);
  assert.match(result.body.error.message, /Employee username/);
});

test('Admin password change hashes once and only the new password authenticates', async (t) => {
  const admin = adminRecord();
  setModelQuery(t, Admin, 'findById', () => selected(admin));
  setModelQuery(t, Admin, 'findOne', (query) => selected(query.email ? admin : null));
  setModelQuery(t, Employee, 'findOne', () => selected(null));
  const res = response();
  await updateAdminCredentials({ admin, body: { currentPassword: 'CurrentPass1', newPassword: 'NewPassword2' } }, res, (error) => { throw error; });
  const result = res.result();
  assert.equal(result.status, 200);
  assert.notEqual(admin.passwordHash, 'NewPassword2');
  assert.equal(await bcrypt.compare('NewPassword2', admin.passwordHash), true);
  assert.equal(JSON.stringify(result.body).includes(admin.passwordHash), false);
  assert.equal((await performLogin({ accountType: 'admin', identifier: 'admin@example.com', password: 'CurrentPass1' })).status, 401);
  assert.equal((await performLogin({ accountType: 'admin', identifier: 'admin@example.com', password: 'NewPassword2' })).status, 200);
});

test('Admin can change username and password together; passwords under four characters are rejected', async (t) => {
  const admin = adminRecord();
  const result = await performCredentialUpdate(t, admin, { currentPassword: 'CurrentPass1', username: 'new.admin', newPassword: 'NewPassword2' });
  assert.equal(result.status, 200);
  assert.equal(admin.username, 'new.admin');
  assert.equal(await bcrypt.compare('NewPassword2', admin.passwordHash), true);
  const invalid = await performCredentialUpdate(t, adminRecord(), { currentPassword: 'CurrentPass1', newPassword: 'abc' });
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.error.message, /4-128 characters/);
});

test('username setup and password change keep email fallback and enable new username login', async (t) => {
  const admin = adminRecord();
  setModelQuery(t, Admin, 'findById', () => selected(admin));
  setModelQuery(t, Admin, 'findOne', (query) => {
    if (query.username && query._id?.$ne) return selected(null);
    return selected((query.username && query.username === admin.username) || (query.email && query.email === admin.email) ? admin : null);
  });
  setModelQuery(t, Employee, 'findOne', () => selected(null));
  const updateResponse = response();
  await updateAdminCredentials({ admin, body: { currentPassword: 'CurrentPass1', username: 'first.admin', newPassword: 'UpdatedPass2' } }, updateResponse, (error) => { throw error; });
  assert.equal(updateResponse.result().status, 200);
  assert.equal((await performLogin({ accountType: 'admin', identifier: 'first.admin', password: 'CurrentPass1' })).status, 401);
  assert.equal((await performLogin({ accountType: 'admin', identifier: 'first.admin', password: 'UpdatedPass2' })).status, 200);
  assert.equal((await performLogin({ accountType: 'admin', identifier: 'admin@example.com', password: 'UpdatedPass2' })).status, 200);
});

test('credential changes require a current password and at least one new value', async (t) => {
  const admin = adminRecord();
  const result = await performCredentialUpdate(t, admin, { username: 'new.admin' });
  assert.equal(result.status, 400);
});

test('Employee and unauthenticated requests cannot pass Admin-only authentication', async () => {
  for (const authorization of [undefined, `Bearer ${jwt.sign({ id: 'employee-1', accountType: 'employee' }, process.env.JWT_SECRET)}`]) {
    const res = response();
    let nextCalled = false;
    await authenticateAdmin({ headers: authorization ? { authorization } : {} }, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.ok([401, 403].includes(res.result().status));
  }
});

test('Employee username cannot collide with an Admin username on creation', async (t) => {
  const { createEmployee } = require('../controllers/employeeController');
  setModelQuery(t, Admin, 'findOne', () => selected({ _id: 'admin-1' }));
  const res = response();
  await createEmployee({ body: { name: 'Employee', username: 'veerhanuman', password: 'EmployeePass1' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
});

test('Admin username schema is optional, normalized and sparse-unique', () => {
  const username = Admin.schema.path('username');
  assert.equal(username.options.required, undefined);
  assert.equal(username.options.lowercase, true);
  assert.equal(username.options.trim, true);
  assert.equal(username.options.unique, true);
  assert.equal(username.options.sparse, true);
});
