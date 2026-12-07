import assert from 'node:assert/strict';
import test from 'node:test';
import { session, tokenExpiry } from './session.mjs';

test('reads JWT expiry in milliseconds and rejects malformed expiry', () => {
  const token = payload => `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;
  assert.equal(tokenExpiry(token({ exp: 1780000000 })), 1780000000000);
  assert.equal(tokenExpiry(token({ exp: '1780000000' })), 0);
  assert.equal(tokenExpiry('not-a-jwt'), 0);
});

test('an old unauthorized response cannot clear a newer session', async (t) => {
  const storage = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });

  await session.write('previous');
  await session.write('current');
  assert.equal(await session.clear('previous'), false);
  assert.equal(await session.read(), 'current');
  assert.equal(await session.clear('current'), true);
  assert.equal(await session.read(), null);
});
