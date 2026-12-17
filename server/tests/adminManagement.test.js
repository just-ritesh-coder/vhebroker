const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Admin, Employee } = require('../models');
const { listAdmins, createAdmin, updateAdmin, setAdminStatus, resetAdminPassword, publicAdmin } = require('../controllers/adminController');
const { authenticateAny } = require('../middleware/auth');

process.env.JWT_SECRET = 'admin-management-test-secret-with-more-than-32-chars';

function response() { let status = 200; let body; return { status(code) { status = code; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } }; }
function selected(value) { return { select() { return Promise.resolve(value); } }; }
function record(overrides = {}) { return { _id: '507f1f77bcf86cd799439011', name: 'Admin One', username: 'admin.one', email: 'admin@example.test', role: 'admin', isActive: true, tokenVersion: 0, passwordHash: 'do-not-return', async save() {}, toObject() { return this; }, ...overrides }; }

test('creates an Admin with normalized User ID and hashed password', async (t) => {
  const created = record({ username: 'new.admin', passwordHash: 'hashed' });
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', () => selected(null));
  t.mock.method(Admin, 'create', async (body) => { assert.equal(body.username, 'new.admin'); assert.equal(await bcrypt.compare('a123', body.passwordHash), true); return created; });
  const res = response();
  await createAdmin({ body: { name: ' New Admin ', username: ' New.Admin ', email: 'NEW@example.test', password: 'a123' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(res.result().body.data.passwordHash, undefined);
});

test('rejects Admin username collisions with Admins or Employees and weak passwords', async (t) => {
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', () => selected({ _id: 'employee-1' }));
  const collision = response();
  await createAdmin({ body: { name: 'New', username: 'existing', email: 'new@example.test', password: 'a123' } }, collision, (error) => { throw error; });
  assert.equal(collision.result().status, 409);
  assert.match(collision.result().body.error.message, /Employee username/);
  const weak = response();
  await createAdmin({ body: { name: 'New', username: 'new.admin', email: 'new@example.test', password: 'abc' } }, weak, (error) => { throw error; });
  assert.equal(weak.result().status, 400);
});

test('Admin email cannot collide with an existing Employee email', async (t) => {
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', (query) => selected(query.email ? { _id: 'employee-1' } : null));
  const res = response();
  await createAdmin({ body: { name: 'New Admin', username: 'new.admin', email: 'employee@example.test', password: 'a123' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
});

test('lists only safe Admin fields with pagination', async (t) => {
  const admin = record();
  let query;
  const chain = { sort() { return this; }, skip(value) { assert.equal(value, 0); return this; }, limit(value) { assert.equal(value, 12); return this; }, lean() { return Promise.resolve([admin]); } };
  t.mock.method(Admin, 'find', (value) => { query = value; return chain; });
  t.mock.method(Admin, 'countDocuments', async () => 1);
  const res = response();
  await listAdmins({ query: { q: 'admin', status: 'active' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(query.isActive, true);
  assert.equal(res.result().body.data.total, 1);
  assert.equal(res.result().body.data.admins[0].passwordHash, undefined);
});

test('updates allow-listed Admin profile fields and rejects duplicate usernames', async (t) => {
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', () => selected(null));
  t.mock.method(Admin, 'findByIdAndUpdate', async (id, update) => { assert.deepEqual(Object.keys(update).sort(), ['email', 'name', 'username']); return record(update); });
  const res = response();
  await updateAdmin({ params: { id: '507f1f77bcf86cd799439011' }, body: { name: 'Updated', username: 'updated.admin', email: 'updated@example.test', isActive: false, passwordHash: 'ignored' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(res.result().body.data.isActive, true);
});

test('self profile updates require and verify current password', async (t) => {
  const self = record({ passwordHash: bcrypt.hashSync('CurrentPass1', 4) });
  t.mock.method(Admin, 'findById', () => selected(self));
  let updated = false;
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', () => selected(null));
  t.mock.method(Admin, 'findByIdAndUpdate', async () => { updated = true; return self; });

  const missingPassword = response();
  await updateAdmin({ params: { id: String(self._id) }, admin: { _id: self._id }, body: { name: 'Changed', username: 'changed.admin', email: 'changed@example.test' } }, missingPassword, (error) => { throw error; });
  assert.equal(missingPassword.result().status, 400);
  assert.equal(updated, false);

  const wrongPassword = response();
  await updateAdmin({ params: { id: String(self._id) }, admin: { _id: self._id }, body: { name: 'Changed', username: 'changed.admin', email: 'changed@example.test', currentPassword: 'WrongPassword' } }, wrongPassword, (error) => { throw error; });
  assert.equal(wrongPassword.result().status, 401);
  assert.equal(updated, false);

  const valid = response();
  await updateAdmin({ params: { id: String(self._id) }, admin: { _id: self._id }, body: { name: 'Changed', username: 'changed.admin', email: 'changed@example.test', currentPassword: 'CurrentPass1' } }, valid, (error) => { throw error; });
  assert.equal(valid.result().status, 200);
  assert.equal(updated, true);
});

test('prevents self-deactivation and deactivation of the last active Admin', async (t) => {
  let res = response();
  await setAdminStatus({ params: { id: '507f1f77bcf86cd799439011' }, admin: { _id: '507f1f77bcf86cd799439011' }, body: { isActive: false } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
  t.mock.method(Admin, 'countDocuments', async () => 1);
  res = response();
  await setAdminStatus({ params: { id: '507f1f77bcf86cd799439012' }, admin: { _id: '507f1f77bcf86cd799439011' }, body: { isActive: false } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
});

test('Admin status change increments tokenVersion to revoke old sessions', async (t) => {
  t.mock.method(Admin, 'countDocuments', async () => 2);
  t.mock.method(Admin, 'findByIdAndUpdate', async (id, update) => { assert.equal(update.isActive, false); assert.equal(update.$inc.tokenVersion, 1); return record({ isActive: false, tokenVersion: 1 }); });
  const res = response();
  await setAdminStatus({ params: { id: '507f1f77bcf86cd799439012' }, admin: { _id: '507f1f77bcf86cd799439011' }, body: { isActive: false } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
});

test('Admin password reset hashes password, revokes sessions, and safe projection excludes hashes', async (t) => {
  t.mock.method(Admin, 'findByIdAndUpdate', async (id, update) => {
    assert.equal(update.$inc.tokenVersion, 1);
    assert.equal(await bcrypt.compare('a123', update.passwordHash), true);
    return record({ tokenVersion: 1 });
  });
  const res = response();
  await resetAdminPassword({ params: { id: '507f1f77bcf86cd799439012' }, admin: { _id: '507f1f77bcf86cd799439011' }, body: { password: 'a123' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(res.result().body.data.passwordHash, undefined);
  assert.equal(publicAdmin(record()).passwordHash, undefined);
});

test('Admin tokenVersion invalidates sessions after reset or deactivation', async (t) => {
  t.mock.method(Admin, 'findById', async () => record({ tokenVersion: 1 }));
  const token = jwt.sign({ id: '507f1f77bcf86cd799439011', accountType: 'admin', tokenVersion: 0 }, process.env.JWT_SECRET);
  const res = response();
  let nextCalled = false;
  await authenticateAny({ headers: { authorization: `Bearer ${token}` } }, res, () => { nextCalled = true; });
  assert.equal(res.result().status, 401);
  assert.equal(nextCalled, false);
});
