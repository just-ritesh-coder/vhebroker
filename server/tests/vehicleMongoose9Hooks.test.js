const test = require('node:test');
const assert = require('node:assert/strict');
const Vehicle = require('../models/Vehicle');

const registeredHook = (operation, name) => {
  const hook = Vehicle.schema.s.hooks._pres.get(operation)?.find((entry) => entry.fn.name === name)?.fn;
  assert.equal(typeof hook, 'function', `expected ${name} to be registered for ${operation}`);
  return hook;
};

test('Mongoose 9 Vehicle save hook calculates status and rejects invalid quantities', () => {
  const hook = registeredHook('save', 'validateAndSetAvailabilityStatus');
  const vehicle = new Vehicle({ totalQuantity: 10, availableQuantity: 4, isActive: true });

  hook.call(vehicle);
  assert.equal(vehicle.availabilityStatus, 'Partially Available');

  const invalid = new Vehicle({ totalQuantity: 2, availableQuantity: 3, isActive: true });
  assert.throws(() => hook.call(invalid), /Available quantity cannot exceed total quantity/);
});

test('Mongoose 9 Vehicle update hook computes status and rejects invalid quantities', async () => {
  const hook = registeredHook('findOneAndUpdate', 'updateAvailabilityStatusBeforeFindOneAndUpdate');
  const update = { $set: { availableQuantity: 4 } };
  const query = {
    getUpdate: () => update,
    getQuery: () => ({ _id: 'vehicle-id' }),
    model: { findOne: async () => ({ totalQuantity: 10, availableQuantity: 2, isActive: true }) },
  };

  await hook.call(query);
  assert.equal(update.$set.availabilityStatus, 'Partially Available');

  const invalid = {
    ...query,
    getUpdate: () => ({ $set: { availableQuantity: 11 } }),
  };
  await assert.rejects(hook.call(invalid), /Available quantity cannot exceed total quantity/);
});
