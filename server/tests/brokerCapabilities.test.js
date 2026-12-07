const test = require('node:test');
const assert = require('node:assert/strict');
const Broker = require('../models/Broker');
const { validateBrokerInput } = require('../validators/brokerValidator');
const { formatBrokerResponse } = require('../utils/brokerSummary');

test('accepts distinct decimal capabilities alongside legacy vehicle types', () => {
  const capabilities = [
    { vehicleType: 'Full Body', capacityTons: 15 },
    { vehicleType: 'Container', capacityTons: 20.5 },
    { vehicleType: 'Container', capacityTons: 18 },
    { vehicleType: 'Half Body', capacityTons: 0.05 },
  ];
  const payload = { companyName: 'Test Broker', mobile: '9123456789', vehicleTypes: ['Custom'], vehicleCapabilities: capabilities };
  const result = validateBrokerInput(payload);
  assert.equal(result.isValid, true);
  const document = new Broker(result.sanitized);
  assert.equal(document.validateSync(), undefined);
  const response = formatBrokerResponse(document);
  assert.deepEqual(response.vehicleCapabilities, capabilities);
  assert.deepEqual(response.vehicleTypes, ['Custom']);
});

test('rejects invalid and duplicate capability entries', () => {
  const valid = { vehicleType: 'Trailer', capacityTons: 32 };
  for (const capabilities of [
    null, {}, [null], [{ ...valid, vehicleType: 'Unknown' }],
    [valid, { ...valid, vehicleType: ' Trailer ' }],
    ...[undefined, 0, -1, Infinity, NaN, '32', true].map(capacityTons => [{ ...valid, capacityTons }]),
  ]) {
    const result = validateBrokerInput({ vehicleCapabilities: capabilities }, true);
    assert.equal(result.isValid, false);
    assert.ok(result.errors.vehicleCapabilities);
  }
});

test('returns an empty list for legacy records and distinguishes omitted updates from clearing', () => {
  assert.deepEqual(formatBrokerResponse({ vehicleTypes: ['Open Body'] }).vehicleCapabilities, []);
  assert.deepEqual(validateBrokerInput({ notes: 'Updated' }, true).sanitized, { notes: 'Updated' });
  assert.deepEqual(validateBrokerInput({ vehicleCapabilities: [] }, true).sanitized, { vehicleCapabilities: [] });
});
