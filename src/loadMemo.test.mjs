import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getLoadDocumentSections } from './utils/loadDocument.mjs';
import { loadToForm, buildLoadEditPayload } from './utils/loadEdit.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('New Load places an unrestricted optional Memo Number immediately after LR Number', () => {
  const form = read('./components/LoadEntryForm.jsx');
  const lr = form.indexOf('id="load-entry-lr"');
  const memo = form.indexOf('id="load-entry-memo"');
  const packages = form.indexOf('id="load-entry-packages"');
  assert.ok(lr >= 0 && lr < memo && memo < packages);
  assert.match(form, /id="load-entry-memo" label="Memo Number" value=\{form\.memoNumber\} onChange=\{\(event\) => set\('memoNumber', event\.target\.value\)\}/);
  assert.match(form, /memoNumber: ''/);
  assert.match(form, /memoNumber: form\.memoNumber\.trim\(\)/);
  assert.match(form, /setForm\(EMPTY\)/);
});

test('Load details and both registers display a present memo without rendering absent values', () => {
  const workflow = read('./pages/LoadManagementWorkflow.jsx');
  assert.match(workflow, /load\.memoNumber != null && String\(load\.memoNumber\)\.trim\(\) !== ''/);
  assert.match(workflow, /Memo No\.: <strong/);
  assert.match(workflow, /Memo: \{String\(load\.memoNumber\)\}/);
  assert.match(workflow, /Search delivered LR, memo, route/);
  assert.match(workflow, /Search LR, memo, route/);
});

test('historical Load documents format absent and null memo values safely', () => {
  for (const memoNumber of [undefined, null, '']) {
    const load = { lrNumber: 'LR-1', memoNumber, from: 'Origin', to: 'Destination', status: 'pending_loading' };
    const reference = getLoadDocumentSections(load).find((section) => section.title === 'Load Reference');
    assert.equal(reference.rows[1][1], '—');
    assert.doesNotMatch(reference.rows.flat().join(' '), /undefined|null/);
  }
});

test('Phase 1 location autocomplete fields remain in New Load after Memo Number insertion', () => {
  const form = read('./components/LoadEntryForm.jsx');
  for (const id of ['load-entry-from', 'load-entry-to', 'load-entry-loading', 'load-entry-unloading']) {
    assert.match(form, new RegExp(`<CityAutocomplete id="${id}"`));
  }
});
