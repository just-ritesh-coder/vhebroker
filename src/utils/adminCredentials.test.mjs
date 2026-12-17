import test from 'node:test';
import assert from 'node:assert/strict';
import { adminCredentialErrorMessage, buildAdminCredentialPayload, canManageAdminCredentials } from './adminCredentials.mjs';

test('builds username-only credential request', () => {
  assert.deepEqual(buildAdminCredentialPayload({ username: ' VeerHanuman ', currentPassword: 'Current1' }), {
    payload: { currentPassword: 'Current1', username: 'veerhanuman' },
  });
});

test('builds password-only request without resending the existing username', () => {
  assert.deepEqual(buildAdminCredentialPayload({ username: 'veerhanuman', currentUsername: 'veerhanuman', currentPassword: 'Current1', newPassword: 'NewPass2', confirmNewPassword: 'NewPass2' }), {
    payload: { currentPassword: 'Current1', newPassword: 'NewPass2' },
  });
});

test('builds combined username and password request', () => {
  assert.deepEqual(buildAdminCredentialPayload({ username: 'admin', currentUsername: 'veerhanuman', currentPassword: 'Current1', newPassword: 'NewPass2', confirmNewPassword: 'NewPass2' }), {
    payload: { currentPassword: 'Current1', username: 'admin', newPassword: 'NewPass2' },
  });
});

test('builds a normalized email-only credential request', () => {
  assert.deepEqual(buildAdminCredentialPayload({ username: 'admin.one', currentUsername: 'admin.one', email: ' NEW@Example.Test ', currentEmail: 'old@example.test', currentPassword: 'Current1' }), {
    payload: { currentPassword: 'Current1', email: 'new@example.test' },
  });
});

test('requires current password and matching confirmation before submission', () => {
  assert.match(buildAdminCredentialPayload({ username: 'newadmin', currentPassword: '' }).error, /current password/i);
  assert.match(buildAdminCredentialPayload({ username: 'newadmin', currentPassword: 'Current1', newPassword: 'NewPass2', confirmNewPassword: 'different' }).error, /do not match/i);
});

test('requires a requested credential change', () => {
  assert.match(buildAdminCredentialPayload({ username: 'veerhanuman', currentUsername: 'veerhanuman', email: 'admin@example.test', currentEmail: 'admin@example.test', currentPassword: 'Current1' }).error, /new User ID, email or password/i);
});

test('validates changed email and protects it with the current password', () => {
  assert.match(buildAdminCredentialPayload({ username: 'admin', currentUsername: 'admin', email: 'invalid', currentEmail: 'old@example.test', currentPassword: 'Current1' }).error, /valid Admin email/i);
  assert.match(buildAdminCredentialPayload({ username: 'admin', currentUsername: 'admin', email: 'new@example.test', currentEmail: 'old@example.test' }).error, /current password/i);
});

test('accepts a four-character new password and rejects shorter values', () => {
  const valid = buildAdminCredentialPayload({ username: 'veerhanuman', currentUsername: 'veerhanuman', currentPassword: 'Current1', newPassword: 'a123', confirmNewPassword: 'a123' });
  assert.equal(valid.payload.newPassword, 'a123');
  assert.match(buildAdminCredentialPayload({ username: 'veerhanuman', currentUsername: 'veerhanuman', currentPassword: 'Current1', newPassword: 'abc', confirmNewPassword: 'abc' }).error, /4-128 characters/);
});

test('maps backend collision and authorization errors to clear messages', () => {
  assert.match(adminCredentialErrorMessage({ status: 409, message: 'Username conflicts with an Employee username' }), /Employee/i);
  assert.match(adminCredentialErrorMessage({ status: 409, message: 'Email is already in use by another account' }), /another account/i);
  assert.match(adminCredentialErrorMessage({ status: 409, message: 'Username is already in use' }), /already in use/i);
  assert.match(adminCredentialErrorMessage({ status: 401, data: { error: { code: 'INVALID_CURRENT_PASSWORD' } } }), /Current password is incorrect/i);
  assert.match(adminCredentialErrorMessage({ status: 401 }), /session has expired/i);
  assert.match(adminCredentialErrorMessage({ status: 403 }), /Only an Admin/i);
});

test('only Admin accounts can manage Admin credentials', () => {
  assert.equal(canManageAdminCredentials({ accountType: 'admin' }), true);
  assert.equal(canManageAdminCredentials({ accountType: 'employee' }), false);
  assert.equal(canManageAdminCredentials(null), false);
});
