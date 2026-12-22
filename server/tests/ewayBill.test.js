const test = require('node:test');
const assert = require('node:assert/strict');
const { indiaDayBounds, ewayExpiryFilter, activeEwayFilter } = require('../utils/ewayBill');

test('backend E-Way warning windows use Asia/Kolkata boundaries and the 48-hour limit', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  const { start, end } = indiaDayBounds(now);
  assert.equal(start.toISOString(), '2026-12-12T18:30:00.000Z');
  assert.equal(end.toISOString(), '2026-12-13T18:30:00.000Z');
  for (const category of ['expired', 'expiresToday', 'expiringSoon']) {
    const filter = ewayExpiryFilter(category, now);
    assert.equal(filter.$or.length, 2);
    assert.ok(filter.$or[0].ewayBillNumber);
    assert.ok(filter.$or[1].ewayBills.$elemMatch.number);
    assert.deepEqual(filter.$or[0].ewayBillExpiresAt, filter.$or[1].ewayBills.$elemMatch.expiryDate);
  }
  assert.deepEqual(ewayExpiryFilter('expired', now).$or[0].ewayBillExpiresAt, { $lt: now });
  assert.deepEqual(ewayExpiryFilter('expiresToday', now).$or[0].ewayBillExpiresAt, { $gte: now, $lt: end });
  assert.deepEqual(ewayExpiryFilter('expiringSoon', now).$or[0].ewayBillExpiresAt, { $gte: end, $lte: new Date('2026-12-15T04:00:00.000Z') });
  for (const category of ['expired', 'expiresToday', 'expiringSoon']) assert.deepEqual(activeEwayFilter(category, now).status, { $ne: 'completed' });
  assert.equal(ewayExpiryFilter('invalid', now), null);
});
