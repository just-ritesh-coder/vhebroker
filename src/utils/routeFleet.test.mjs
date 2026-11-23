import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeRouteFleet } from './routeFleet.mjs';

test('summarizes the API route-keyed fleet shape', () => {
  const result = summarizeRouteFleet({
    'Delhi → Jaipur': [
      { availableQuantity: 2, totalQuantity: 3, vehicleType: 'Container' },
      { availableQuantity: 1, totalQuantity: 2, vehicleType: 'Trailer' },
    ],
  }, { from: 'Delhi', to: 'Jaipur' });

  assert.deepEqual(result, {
    availableQuantity: 3,
    totalQuantity: 5,
    vehicleTypes: ['Container', 'Trailer'],
  });
});

test('supports the legacy array shape and case-insensitive route matching', () => {
  const result = summarizeRouteFleet([
    { from: 'Delhi', to: 'Jaipur', availableQuantity: 1, totalQuantity: 4, vehicleTypes: ['Open Body'] },
  ], { from: 'delhi', to: 'jaipur' });

  assert.deepEqual(result, {
    availableQuantity: 1,
    totalQuantity: 4,
    vehicleTypes: ['Open Body'],
  });
});

test('returns no fleet summary for an empty route list', () => {
  assert.equal(summarizeRouteFleet({ 'Delhi → Jaipur': [] }, { from: 'Delhi', to: 'Jaipur' }), null);
});
