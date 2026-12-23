import test from 'node:test';
import assert from 'node:assert/strict';
import { loadToForm, buildLoadEditPayload, validateLoadEdit } from './loadEdit.mjs';
import { localDateInputValue } from './dateInput.mjs';
import { getLoadDocumentSections } from './loadDocument.mjs';

test('fresh Load Date default uses the local calendar date', () => {
  assert.equal(localDateInputValue(new Date(2026, 11, 23, 0, 5)), '2026-12-23');
});

test('historical Load without Load Date remains blank and unrelated edits do not fabricate one', () => {
  const form = loadToForm({ from: 'Bhiwandi', to: 'Pune', lrNumber: 'LR-OLD', status: 'completed', loadedAt: '2020-01-01T00:00:00Z' });
  assert.equal(form.loadDate, '');
  assert.equal('loadDate' in buildLoadEditPayload(form), false);
  assert.equal(validateLoadEdit(form, 'completed').loadDate, undefined);
});

test('Load Date stays date-only in edit payload and does not alter lifecycle timestamp values', () => {
  const form = loadToForm({ from: 'A', to: 'B', lrNumber: 'LR-1', loadDate: '2026-12-14', loadedAt: '2026-12-14T10:10:00.000Z', unloadedAt: '2026-12-15T10:10:00.000Z' });
  form.loadDate = '2026-12-16';
  const payload = buildLoadEditPayload(form);
  assert.equal(payload.loadDate, '2026-12-16');
  assert.equal('loadedAt' in payload, false);
  assert.equal('unloadedAt' in payload, false);
});

test('Load document shows business Load Date separately from Loaded At and preserves missing historical dates', () => {
  const rows = getLoadDocumentSections({ loadDate: '2026-12-14', loadedAt: '2026-12-14T10:10:00.000Z' }).find((section) => section.title === 'Operational Dates').rows;
  assert.equal(rows[0][0], 'Load Date');
  assert.equal(rows[0][1], '14 Dec 2026');
  assert.equal(rows[1][0], 'Loaded At');
  const historicalRows = getLoadDocumentSections({ loadedAt: '2020-01-01T00:00:00.000Z' }).find((section) => section.title === 'Operational Dates').rows;
  assert.equal(historicalRows[0][0], 'Loaded At');
});
