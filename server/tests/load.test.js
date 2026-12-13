const test = require('node:test');
const assert = require('node:assert/strict');
const { validateBody, listQuery } = require('../controllers/loadController');

const valid = { lrNumber: 'LR-1001', from: 'Bhiwandi', to: 'Lucknow', packageQuantity: 10, weight: 2.5, weightUnit: 'MT' };

test('accepts a valid load payload', () => assert.deepEqual(validateBody(valid), {}));
test('requires LR number and route', () => {
  const errors = validateBody({});
  assert.ok(errors.lrNumber); assert.ok(errors.from); assert.ok(errors.to);
});
test('rejects negative quantities and weight', () => {
  const errors = validateBody({ ...valid, packageQuantity: -1, weight: -2 });
  assert.ok(errors.packageQuantity); assert.ok(errors.weight);
});
test('rejects invalid weight unit and status', () => {
  const errors = validateBody({ ...valid, weightUnit: 'TON', status: 'cancelled' });
  assert.ok(errors.weightUnit); assert.ok(errors.status);
});
test('rejects unload time before load time', () => {
  const errors = validateBody({ ...valid, loadedAt: '2026-01-02T10:00:00Z', unloadedAt: '2026-01-02T09:00:00Z' });
  assert.equal(errors.unloadedAt, 'Unload time cannot be earlier than load time');
});
test('requires unload time for completed loads', () => {
  const errors = validateBody({ ...valid, status: 'completed' });
  assert.equal(errors.unloadedAt, 'Completed loads require an unload time');
});
test('rejects malformed vehicle and driver mobile', () => {
  const errors = validateBody({ ...valid, vehicleNumber: '!', driverMobile: '123' });
  assert.ok(errors.vehicleNumber); assert.ok(errors.driverMobile);
});
test('allows manual consignor and consignee names', () => {
  assert.deepEqual(validateBody({ ...valid, consignor: { name: 'Sender' }, consignee: { name: 'Receiver' } }), {});
});

test('E-Way expiry list filter combines with normal Load search filters', () => {
  const now = new Date('2026-12-13T04:00:00.000Z');
  const query = listQuery({ query: { q: 'LR-10', ewayStatus: 'expiresToday' } }, now);
  assert.ok(query.$or);
  assert.deepEqual(query.ewayBillExpiresAt, { $gte: now, $lt: new Date('2026-12-13T18:30:00.000Z') });
  assert.deepEqual(query.ewayBillNumber, { $exists: true, $nin: ['', null] });
});
