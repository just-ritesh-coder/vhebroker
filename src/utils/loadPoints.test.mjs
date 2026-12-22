import test from 'node:test';
import assert from 'node:assert/strict';
import { addLoadPoint, cleanLoadPoints, displayLoadPoints, loadPointsFromRecord, MAX_LOAD_POINTS, removeLoadPoint } from './loadPoints.mjs';

test('Load point normalization trims blanks and removes normalized duplicates without changing order', () => {
  assert.deepEqual(cleanLoadPoints([' Malad ', '', 'Bhiwandi', 'malad', 'Vashi']), ['Malad', 'Bhiwandi', 'Vashi']);
});

test('Load point editor hydration supports plural and historical singular records', () => {
  assert.deepEqual(loadPointsFromRecord({ loadingPoints: ['Malad', 'Vashi'], loadingPoint: 'stale' }, 'loadingPoints', 'loadingPoint'), ['Malad', 'Vashi']);
  assert.deepEqual(loadPointsFromRecord({ loadingPoint: 'Malad' }, 'loadingPoints', 'loadingPoint'), ['Malad']);
  assert.deepEqual(loadPointsFromRecord({}, 'loadingPoints', 'loadingPoint'), ['']);
});

test('Load point display handles plural, singular and missing values cleanly', () => {
  assert.equal(displayLoadPoints({ loadingPoints: ['Malad', 'Bhiwandi', 'Vashi'] }, 'loadingPoints', 'loadingPoint'), 'Malad → Bhiwandi → Vashi');
  assert.equal(displayLoadPoints({ loadingPoint: 'Malad' }, 'loadingPoints', 'loadingPoint'), 'Malad');
  assert.equal(displayLoadPoints({ loadingPoints: ['', '  '] }, 'loadingPoints', 'loadingPoint'), '');
});

test('Load point inputs cap at the five-point UI limit and preserve order', () => {
  assert.equal(MAX_LOAD_POINTS, 5);
  assert.deepEqual(cleanLoadPoints(['A', 'B', 'C', 'D', 'E', 'F']), ['A', 'B', 'C', 'D', 'E']);
  const added = addLoadPoint(['A']);
  assert.deepEqual(added, ['A', '']);
  assert.deepEqual(removeLoadPoint(added, 0), ['']);
  const five = ['A', 'B', 'C', 'D', 'E'];
  assert.equal(addLoadPoint(five), five);
  assert.deepEqual(removeLoadPoint(five, 2), ['A', 'B', 'D', 'E']);
});
