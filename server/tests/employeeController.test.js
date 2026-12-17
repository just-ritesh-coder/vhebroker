const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { Admin, Employee } = require('../models');
const { createEmployee, updateEmployee, resetEmployeePassword, publicEmployee } = require('../controllers/employeeController');

function response() { let status = 200; let body; return { status(code) { status = code; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } }; }
function selected(value) { return { select() { return Promise.resolve(value); } }; }

test('admin can create employee and API response excludes passwordHash', async (t) => {
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', () => selected(null));
  const employee = { _id: 'employee-1', name: 'New Employee', username: 'new.employee', email: 'new@example.com', mobile: '', status: 'active', createdAt: new Date(), updatedAt: new Date(), lastLoginAt: null, passwordHash: 'hash', toObject() { return this; } };
  t.mock.method(Employee, 'create', async (data) => { assert.notEqual(data.passwordHash, 'plain-password'); return { ...employee, passwordHash: data.passwordHash }; });
  const res = response();
  await createEmployee({ admin: { _id: 'admin-1' }, body: { name: 'New Employee', username: 'new.employee', email: 'new@example.com', password: 'plain-password1', status: 'active' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.equal(res.result().body.data.passwordHash, undefined);
});

test('duplicate username/email is rejected', async (t) => {
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', () => selected({ _id: 'existing', username: 'new.employee' }));
  const res = response();
  await createEmployee({ body: { name: 'New Employee', username: 'new.employee', password: 'plain-password1' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
});

test('Employee email cannot collide with an existing Admin email', async (t) => {
  t.mock.method(Admin, 'findOne', (query) => selected(query.email ? { _id: 'admin-1', email: 'used@example.test' } : null));
  t.mock.method(Employee, 'findOne', () => selected(null));
  const res = response();
  await createEmployee({ body: { name: 'New Employee', username: 'new.employee', email: 'USED@example.test', password: 'plain-password1' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 409);
});

test('admin update is allow-listed and password reset hashes replacement password', async (t) => {
  t.mock.method(Admin, 'findOne', () => selected(null));
  t.mock.method(Employee, 'findOne', () => selected(null));
  const updated = { _id: 'employee-1', name: 'Updated', username: 'updated', email: '', mobile: '', status: 'inactive', tokenVersion: 1, toObject() { return this; } };
  t.mock.method(Employee, 'findByIdAndUpdate', async (id, update) => {
    if (update.passwordHash) { assert.equal(update.$inc.tokenVersion, 1); assert.notEqual(update.passwordHash, 'NewPassword1'); assert.equal(await bcrypt.compare('NewPassword1', update.passwordHash), true); }
    return updated;
  });
  let res = response();
  await updateEmployee({ params: { id: '507f1f77bcf86cd799439011' }, body: { name: 'Updated', username: 'updated', email: '', mobile: '', status: 'inactive', passwordHash: 'attacker-value' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  res = response();
  await resetEmployeePassword({ params: { id: '507f1f77bcf86cd799439011' }, body: { password: 'NewPassword1' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
});

test('public employee projection excludes credentials and permissions', () => {
  const publicData = publicEmployee({ _id: 'employee-1', name: 'Employee', username: 'employee', passwordHash: 'hash', permissions: ['anything'], status: 'active' });
  assert.equal(publicData.passwordHash, undefined);
  assert.equal(publicData.permissions, undefined);
});
