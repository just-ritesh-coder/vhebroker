import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { getEwayBillState, getLoadEwayBillState, indiaDayBounds } from './ewayBill.mjs';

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

test('multiple bill status chooses an affected bill and keeps date-only expiry on the IST day', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  assert.equal(getLoadEwayBillState({ ewayBills: [{ number: 'VALID', expiryDate: '2026-12-20' }, { number: 'EXPIRED', expiryDate: '2026-12-12T18:29:59.999Z' }] }, now).state, 'expired');
  assert.equal(getLoadEwayBillState({ ewayBills: [{ number: 'VALID', expiryDate: '2026-12-20' }, { number: 'TODAY', expiryDate: '2026-12-13' }] }, now).state, 'expiresToday');
  assert.equal(getLoadEwayBillState({ ewayBillNumber: 'LEGACY', ewayBillExpiresAt: '2026-12-13' }, now).state, 'expiresToday');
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
    { _id: 'expired-second', status: 'pending_loading', ewayBills: [{ number: 'OK', expiryDate: new Date('2026-12-20T00:00:00Z') }, { number: 'OLD', expiryDate: new Date('2026-12-13T03:59:00Z') }] },
    { _id: 'today-second', status: 'loaded', ewayBills: [{ number: 'OK2', expiryDate: new Date('2026-12-20T00:00:00Z') }, { number: 'TODAY', expiryDate: new Date('2026-12-13T10:00:00Z') }] },
    { _id: 'soon-third', status: 'in_transit', ewayBills: [{ number: 'OK3', expiryDate: new Date('2026-12-20T00:00:00Z') }, { number: 'OK4', expiryDate: new Date('2026-12-20T00:00:00Z') }, { number: 'SOON', expiryDate: new Date('2026-12-14T05:00:00Z') }] },
    { _id: 'two-expired-one-load', status: 'pending_loading', ewayBills: [{ number: 'OLD2', expiryDate: new Date('2026-12-13T03:00:00Z') }, { number: 'OLD3', expiryDate: new Date('2026-12-13T02:00:00Z') }] },
  ];
  const queryMatches = (load, filter) => {
    if (filter.status?.$ne && load.status === filter.status.$ne) return false;
    const matches = (number, expiry, condition) => {
      if (!number || condition.number?.$nin?.some((value) => number === value)) return false;
      if (!(expiry instanceof Date) || Number.isNaN(expiry.getTime())) return false;
      const range = condition.expiryDate || condition.ewayBillExpiresAt;
      return (!range.$lt || expiry < range.$lt) && (!range.$gte || expiry >= range.$gte) && (!range.$lte || expiry <= range.$lte);
    };
    return filter.$or?.some((condition) => condition.ewayBillNumber
      ? matches(load.ewayBillNumber, load.ewayBillExpiresAt, { number: condition.ewayBillNumber, ewayBillExpiresAt: condition.ewayBillExpiresAt })
      : (load.ewayBills || []).some((bill) => matches(bill.number, bill.expiryDate, condition.ewayBills.$elemMatch))) || false;
  };
  const expected = { expired: ['expired', 'expired-second', 'two-expired-one-load'], expiresToday: ['today', 'today-second'], expiringSoon: ['soon', 'boundary', 'soon-third'] };
  for (const [category, ids] of Object.entries(expected)) {
    const statsFilter = activeEwayFilter(category, now);
    const listFilter = listQuery({ query: { status: 'active', ewayStatus: category } }, now);
    assert.deepEqual(listFilter.status, { $ne: 'completed' });
    assert.ok(listFilter.$and.some((filter) => JSON.stringify(filter) === JSON.stringify(statsFilter)));
    assert.deepEqual(loads.filter((load) => queryMatches(load, statsFilter)).map((load) => load._id), ids);
    assert.deepEqual(loads.filter((load) => getLoadEwayBillState(load, now).state === category).filter((load) => load.status !== 'completed').map((load) => load._id), ids);
  }
});

test('E-Way filters compose with search and explicit status while Active cards exclude Delivered Loads', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  const search = listQuery({ query: { status: 'active', q: 'LR-1', ewayStatus: 'expiresToday' } }, now);
  assert.ok(search.$or.some((condition) => condition.lrNumber?.test('LR-1')));
  assert.deepEqual(search.status, { $ne: 'completed' });
  assert.ok(search.$and.some((filter) => filter.$or?.some((condition) => condition.ewayBills)));
  const completed = listQuery({ query: { status: 'completed', ewayStatus: 'expiresToday' } }, now);
  assert.deepEqual(completed.$and, [{ status: 'completed' }, activeEwayFilter('expiresToday', now)]);
});
