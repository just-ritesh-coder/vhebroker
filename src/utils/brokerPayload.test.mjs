import test from 'node:test';
import assert from 'node:assert/strict';
import { brokerPayload } from './brokerPayload.mjs';

const form = {
  company_name: 'Synthetic Transport', contact_person: 'Test Contact', mobile: '9123456789',
  status: 'active', routes: [{ from: 'Delhi', to: 'Jaipur' }, { from: 'Jaipur', to: 'Mumbai' }],
  vehicleCapabilities: [
    { rowId: 'one', vehicleType: 'Full Body', capacityTons: '15' },
    { rowId: 'two', vehicleType: 'Container', capacityTons: '20' },
  ],
};

test('employee create payload omits protected status and retains routes and capabilities', () => {
  const payload = brokerPayload(form, [], 'employee');
  assert.equal('status' in payload, false);
  assert.deepEqual(payload.routes, form.routes);
  assert.deepEqual(payload.vehicleCapabilities, [
    { vehicleType: 'Full Body', capacityTons: 15 },
    { vehicleType: 'Container', capacityTons: 20 },
  ]);
  assert.equal('rowId' in payload.vehicleCapabilities[0], false);
  assert.equal(form.status, 'active');
});

test('admin create and edit preserve existing status behavior', () => {
  assert.equal(brokerPayload(form).status, 'active');
  assert.deepEqual(brokerPayload(form, brokerPayload(form).vehicleCapabilities).vehicleCapabilities, undefined);
});
