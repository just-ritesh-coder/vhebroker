import test from 'node:test';
import assert from 'node:assert/strict';
import { driverTelUri } from './driverPhone.mjs';

test('driver tel URI accepts a valid plain Indian mobile without adding a country code', () => {
  assert.equal(driverTelUri('9876543210'), 'tel:9876543210');
});

test('driver tel URI preserves an explicit +91 country code and removes formatting', () => {
  assert.equal(driverTelUri('+91 9876543210'), 'tel:+919876543210');
  assert.equal(driverTelUri('+91-98765-43210'), 'tel:+919876543210');
  assert.equal(driverTelUri('+91 (987) 654-3210'), 'tel:+919876543210');
});

test('missing, malformed, or invalid Indian numbers do not produce a dialer URI', () => {
  for (const value of ['', '   ', null, undefined, '12345', '1234567890', '+91 12345 67890', '98765abc10', '98+76543210']) {
    assert.equal(driverTelUri(value), null, `expected ${String(value)} to be rejected`);
  }
});

test('explicit international numbers are accepted only in safe E.164 digit lengths', () => {
  assert.equal(driverTelUri('+1 (202) 555-0100'), 'tel:+12025550100');
  assert.equal(driverTelUri('+1234567'), null);
  assert.equal(driverTelUri('+1234567890123456'), null);
});

test('safe Broker dialer URI uses only a normalized tel target and never performs a call', () => {
  assert.equal(driverTelUri('9876543210'), 'tel:9876543210');
  assert.equal(driverTelUri('+91 98765-43210'), 'tel:+919876543210');
  assert.equal(driverTelUri('98765 43210'), 'tel:9876543210');
  assert.equal(driverTelUri('Call me at 9876543210'), null);
});
