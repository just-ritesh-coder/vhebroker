const test = require('node:test');
const assert = require('node:assert/strict');
const { formatVehicleResponse } = require('../controllers/vehicleController');

test('vehicle serialization tolerates a populated Broker that is missing', () => {
  const vehicle = {
    _id: 'vehicle-id', broker: null, vehicleType: 'Truck', capacityTons: 10,
    isActive: true, availabilityStatus: 'Available', servesAllRoutes: true, routes: [],
    toObject() { return { ...this }; },
  };
  const result = formatVehicleResponse(vehicle);
  assert.equal(result.brokerSummary, null);
  assert.equal(result.broker_id, null);
  assert.equal(result.company_name, '');
  assert.equal(result.contact_person, '');
  assert.equal(result.availabilityStatus, 'Unavailable');
  assert.doesNotMatch(`${result.company_name} ${result.contact_person}`, /undefined|null/);
});
