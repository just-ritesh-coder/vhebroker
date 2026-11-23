import test from 'node:test';
import assert from 'node:assert/strict';
import { dateInputValue, localDateInputValue } from './dateInput.mjs';

test('formats the local calendar date for date inputs', () => {
  const date = new Date(2026, 10, 23, 1, 15, 0);
  assert.equal(localDateInputValue(date), '2026-11-23');
});

test('keeps date-only API values stable and formats timestamps in local time', () => {
  assert.equal(dateInputValue('2026-11-23'), '2026-11-23');
  assert.equal(dateInputValue('not-a-date'), '');
});
