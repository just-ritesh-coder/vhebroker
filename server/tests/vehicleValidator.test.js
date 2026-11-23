const test = require('node:test');
const assert = require('node:assert/strict');
const { validateVehicleInput, parseBoolean } = require('../validators/vehicleValidator');

test('parses JSON booleans and explicit boolean strings without truthiness coercion', () => {
  assert.equal(parseBoolean(false), false);
  assert.equal(parseBoolean('false'), false);
  assert.equal(parseBoolean(true), true);
  assert.equal(parseBoolean('true'), true);
  assert.equal(parseBoolean('no'), null);
});

test('preserves a specific route when servesAllRoutes is the string false', () => {
  const result = validateVehicleInput({
    broker: '507f1f77bcf86cd799439011',
    vehicleType: 'Open Body',
    capacityTons: 15,
    totalQuantity: 2,
    availableQuantity: 1,
    servesAllRoutes: 'false',
    routes: [{ from: 'Delhi', to: 'Jaipur' }],
    isActive: 'false',
  }, false, [{ from: 'Delhi', to: 'Jaipur' }]);

  assert.equal(result.isValid, true);
  assert.equal(result.sanitized.servesAllRoutes, false);
  assert.equal(result.sanitized.isActive, false);
  assert.deepEqual(result.sanitized.routes, [{ from: 'Delhi', to: 'Jaipur' }]);
});

test('rejects ambiguous boolean strings', () => {
  const result = validateVehicleInput({
    broker: '507f1f77bcf86cd799439011',
    vehicleType: 'Open Body',
    capacityTons: 15,
    totalQuantity: 2,
    availableQuantity: 1,
    servesAllRoutes: 'no',
  });

  assert.equal(result.isValid, false);
  assert.match(result.errors.servesAllRoutes, /must be a boolean/i);
});
