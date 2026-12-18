import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { getEwayBillState, indiaDayBounds } from './ewayBill.mjs';

const require = createRequire(import.meta.url);
const { activeEwayFilter } = require('../../server/utils/ewayBill.js');
const { listQuery } = require('../../server/controllers/loadController.js');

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

test('E-Way category precedence is mutually exclusive at now, expiry and 48-hour boundaries', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  assert.equal(getEwayBillState('123', now, now).state, 'expiresToday');
  assert.equal(getEwayBillState('123', new Date(now.getTime() + 1), now).state, 'expiresToday');
  assert.equal(getEwayBillState('123', '2026-12-13T03:59:59.999Z', now).state, 'expired');
  assert.equal(getEwayBillState('123', '2026-12-13T10:00:00.000Z', now).state, 'expiresToday');
  assert.equal(getEwayBillState('123', '2026-12-14T05:00:00.000Z', now).state, 'expiringSoon');
  assert.equal(getEwayBillState('123', new Date(now.getTime() + 48 * 60 * 60 * 1000), now).state, 'expiringSoon');
  assert.equal(getEwayBillState('123', new Date(now.getTime() + 48 * 60 * 60 * 1000 + 1000), now).state, 'valid');
});

test('E-Way date-only expiry means the end of that calendar date in India and invalid dates are ignored', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  assert.equal(getEwayBillState('123', '2026-12-13', now).state, 'expiresToday');
  assert.equal(getEwayBillState('123', '2026-12-14', now).state, 'expiringSoon');
  assert.equal(getEwayBillState('123', '2026-02-30', now).state, 'unknown');
  assert.equal(getEwayBillState('123', 'not-a-date', now).state, 'unknown');
  assert.equal(getEwayBillState('123', null, now).state, 'unknown');
  assert.equal(getEwayBillState('', '2026-12-13', now).state, 'not_added');
});

test('UTC calendar differences do not change Asia/Kolkata classification around midnight', () => {
  const beforeIstMidnight = new Date('2026-12-13T18:29:59.000Z');
  assert.equal(getEwayBillState('123', '2026-12-13T18:29:58.000Z', beforeIstMidnight).state, 'expired');
  assert.equal(getEwayBillState('123', '2026-12-13T18:30:00.000Z', beforeIstMidnight).state, 'expiringSoon');
  const atIstMidnight = new Date('2026-12-13T18:30:00.000Z');
  assert.equal(getEwayBillState('123', atIstMidnight, atIstMidnight).state, 'expiresToday');
  assert.equal(getEwayBillState('123', '2026-12-14T00:30:00.000Z', atIstMidnight).state, 'expiresToday');
});

test('server card counts and clicked Active Load filters use the same exclusive E-Way classification query', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  const loads = [
    { _id: 'expired', status: 'pending_loading', ewayBillNumber: 'E1', ewayBillExpiresAt: new Date('2026-12-13T03:59:00Z') },
    { _id: 'today', status: 'loaded', ewayBillNumber: 'E2', ewayBillExpiresAt: new Date('2026-12-13T10:00:00Z') },
    { _id: 'soon', status: 'in_transit', ewayBillNumber: 'E3', ewayBillExpiresAt: new Date('2026-12-14T05:00:00Z') },
    { _id: 'boundary', status: 'pending_loading', ewayBillNumber: 'E4', ewayBillExpiresAt: new Date(now.getTime() + 48 * 60 * 60 * 1000) },
    { _id: 'late', status: 'pending_loading', ewayBillNumber: 'E5', ewayBillExpiresAt: new Date(now.getTime() + 48 * 60 * 60 * 1000 + 1000) },
    { _id: 'delivered', status: 'completed', ewayBillNumber: 'E6', ewayBillExpiresAt: new Date('2026-12-13T10:00:00Z') },
    { _id: 'missing', status: 'loaded', ewayBillNumber: 'E7', ewayBillExpiresAt: null },
    { _id: 'invalid-number', status: 'loaded', ewayBillNumber: '', ewayBillExpiresAt: new Date('2026-12-13T10:00:00Z') },
  ];
  const queryMatches = (load, filter) => {
    if (filter.status?.$ne && load.status === filter.status.$ne) return false;
    if (filter.ewayBillNumber?.$nin?.some((value) => load.ewayBillNumber === value)) return false;
    if (filter.ewayBillNumber?.$exists && !load.ewayBillNumber) return false;
    const expiry = load.ewayBillExpiresAt;
    if (!(expiry instanceof Date) || Number.isNaN(expiry.getTime())) return false;
    const range = filter.ewayBillExpiresAt;
    if (range.$lt && !(expiry < range.$lt)) return false;
    if (range.$gte && !(expiry >= range.$gte)) return false;
    if (range.$lte && !(expiry <= range.$lte)) return false;
    return true;
  };
  const expected = { expired: ['expired'], expiresToday: ['today'], expiringSoon: ['soon', 'boundary'] };
  for (const [category, ids] of Object.entries(expected)) {
    const statsFilter = activeEwayFilter(category, now);
    const listFilter = listQuery({ query: { status: 'active', ewayStatus: category } }, now);
    assert.deepEqual(listFilter, statsFilter);
    assert.deepEqual(loads.filter((load) => queryMatches(load, statsFilter)).map((load) => load._id), ids);
    assert.deepEqual(loads.filter((load) => getEwayBillState(load.ewayBillNumber, load.ewayBillExpiresAt, now).state === category).filter((load) => load.status !== 'completed').map((load) => load._id), ids);
  }
});

test('E-Way filters compose with search and explicit status while Active cards exclude Delivered Loads', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  const search = listQuery({ query: { status: 'active', q: 'LR-1', ewayStatus: 'expiresToday' } }, now);
  assert.ok(search.$or.some((condition) => condition.lrNumber?.test('LR-1')));
  assert.deepEqual(search.status, { $ne: 'completed' });
  assert.deepEqual(search.ewayBillExpiresAt, activeEwayFilter('expiresToday', now).ewayBillExpiresAt);
  const completed = listQuery({ query: { status: 'completed', ewayStatus: 'expiresToday' } }, now);
  assert.deepEqual(completed.$and, [{ status: 'completed' }, activeEwayFilter('expiresToday', now)]);
});
