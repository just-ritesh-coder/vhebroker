import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const form = read('./components/LoadEntryForm.jsx');
const service = read('./services/lrPartyService.js');
const controller = read('../server/controllers/loadController.js');
const model = read('../server/models/LRParty.js');

test('Consignor and Consignee use independent multiple LRParty autocomplete lists', () => {
  assert.match(form, /partyList\('consignors', 'Consignor'\)/);
  assert.match(form, /partyList\('consignees', 'Consignee'\)/);
  assert.match(form, /\+ Add Party/);
  assert.match(form, /MAX_LOAD_PARTIES/);
  assert.match(form, /Search saved Parties or type a new name/);
  assert.match(form, /onChange\(\{ party: null, name, contactNumber: item\.contactNumber/);
  assert.match(form, /\.\.\.value, party: null, name/);
  assert.match(service, /request\(`\/lr-parties/);
});

test('autocomplete can select a partial-search result and still permits arbitrary custom typing', () => {
  assert.match(form, /lrPartyService\.list\(\{ q: term, limit: 8 \}\)/);
  assert.match(form, /function typeName\(name\) \{ onChange\(\{ \.\.\.value, party: null, name \}\)/);
  assert.match(form, /role="listbox"/);
  assert.match(form, /role="option"/);
  assert.match(form, /value=\{query\} onChange=\{\(event\) => typeName\(event\.target\.value\)\}/);
});

test('Load form sends local party name/contact snapshots and no main Party draft/duplicate workflow', () => {
  const submit = form.slice(form.indexOf('const data = {'), form.indexOf('await loadService.create(data)'));
  assert.match(submit, /consignors, consignor: consignors\[0\] \|\| emptyLoadParty\(\)/);
  assert.match(submit, /consignees, consignee: consignees\[0\] \|\| emptyLoadParty\(\)/);
  assert.doesNotMatch(submit, /consignorNewParty|consigneeNewParty|partyModes/);
  assert.doesNotMatch(form, /partyService\.checkDuplicate/);
  assert.match(controller, /const name = String\(snapshot\.name \|\| ''\)/);
  assert.match(controller, /\$setOnInsert: \{ name, contactNumber, normalizedName, normalizedContact \}/);
  assert.match(model, /LRPartySchema\.index\(\{ normalizedName: 1 \}, \{ unique: true \}\)/);
});
