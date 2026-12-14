import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleLocationSearch, searchIndianLocations } from './locationSearch.mjs';

const locations = [
  { city: 'Bhiwandi', state: 'Maharashtra' },
  { city: 'Chennai', state: 'Tamil Nadu' },
  { city: 'Mumbai', state: 'Maharashtra' },
];

test('location suggestions wait for the configured minimum query length', () => {
  assert.deepEqual(searchIndianLocations(locations, 'B', 2), []);
  assert.deepEqual(searchIndianLocations(locations, 'Bhiw', 2).map(({ city }) => city), ['Bhiwandi']);
});

test('local city search ranks prefix matches and supports state/place matching', () => {
  assert.deepEqual(searchIndianLocations(locations, 'maha', 2).map(({ city }) => city), ['Bhiwandi', 'Mumbai']);
  assert.equal(searchIndianLocations(locations, 'chen', 2)[0].city, 'Chennai');
});

test('location suggestion search is debounced and can be cancelled', async () => {
  const values = [];
  const cancel = scheduleLocationSearch('Bhiwandi', 25, (value) => values.push(value));
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(values, ['Bhiwandi']);

  const cancelPending = scheduleLocationSearch('custom place', 25, (value) => values.push(value));
  cancelPending();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(values, ['Bhiwandi']);
  cancel();
});
