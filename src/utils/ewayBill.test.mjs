import test from 'node:test';
import assert from 'node:assert/strict';
import { getEwayBillState, indiaDayBounds } from './ewayBill.mjs';

const now = new Date('2026-12-13T04:00:00.000Z');

test('E-Way states cover missing, unknown, valid, warning, today and expired values', () => {
  assert.equal(getEwayBillState('', null, now).state, 'not_added');
  assert.equal(getEwayBillState('123', null, now).state, 'unknown');
  assert.equal(getEwayBillState('123', '2026-12-16T04:00:00.000Z', now).state, 'valid');
  assert.equal(getEwayBillState('123', '2026-12-14T04:00:00.000Z', now).state, 'expiringSoon');
  assert.equal(getEwayBillState('123', '2026-12-13T10:00:00.000Z', now).state, 'expiresToday');
  assert.equal(getEwayBillState('123', '2026-12-13T03:59:59.000Z', now).state, 'expired');
});

test('India day boundaries are used near UTC midnight boundaries', () => {
  const eveningInIndia = new Date('2026-12-13T18:29:00.000Z');
  const { start, end } = indiaDayBounds(eveningInIndia);
  assert.equal(start.toISOString(), '2026-12-12T18:30:00.000Z');
  assert.equal(end.toISOString(), '2026-12-13T18:30:00.000Z');
  assert.equal(getEwayBillState('123', '2026-12-13T18:29:30.000Z', eveningInIndia).state, 'expiresToday');
  assert.equal(getEwayBillState('123', '2026-12-13T18:30:00.000Z', eveningInIndia).state, 'expiringSoon');
});
