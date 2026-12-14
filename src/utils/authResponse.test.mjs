import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldInvalidateSession } from './authResponse.mjs';

test('wrong current password does not invalidate the active Admin session', () => {
  assert.equal(shouldInvalidateSession(401, { error: { code: 'INVALID_CURRENT_PASSWORD' } }), false);
});

test('other unauthorized responses still invalidate expired or invalid sessions', () => {
  assert.equal(shouldInvalidateSession(401, { error: { message: 'Invalid token' } }), true);
  assert.equal(shouldInvalidateSession(403, { error: { message: 'Forbidden' } }), false);
});
