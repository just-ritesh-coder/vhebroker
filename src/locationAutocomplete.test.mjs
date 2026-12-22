import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchIndianLocations } from './utils/locationSearch.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('shared autocomplete preserves controlled values and accepts arbitrary typed text', () => {
  const component = read('./components/CityAutocomplete.jsx');
  assert.match(component, /value=\{value \|\| ''\}/);
  assert.match(component, /onChange\(e\.target\.value\)/);
  assert.match(component, /onChange\(city\)/);
  assert.match(component, /No saved location matches\. Keep typing your custom place\./);
  assert.match(component, /disabled=\{disabled\}/);
});

test('no matching suggestion leaves a custom location available as the input value', () => {
  const custom = 'ABC Transport Godown, Kalher';
  assert.deepEqual(searchIndianLocations([{ city: 'Mumbai', state: 'Maharashtra' }], custom, 2), []);
  const component = read('./components/CityAutocomplete.jsx');
  assert.match(component, /value=\{value \|\| ''\}/);
  assert.match(component, /onChange\(e\.target\.value\)/);
});

test('New Load route and operational points use string-valued shared autocomplete', () => {
  const form = read('./components/LoadEntryForm.jsx');
  for (const [id, key] of [
    ['load-entry-from', 'from'],
    ['load-entry-to', 'to'],
  ]) {
    assert.match(form, new RegExp(`<CityAutocomplete id="${id}"[^>]*value=\\{form\\.${key}\\}`));
    assert.match(form, new RegExp(`set\\('${key}', value\\)`));
  }
  assert.match(form, /<CityAutocomplete id=\{`load-entry-\$\{field\}-\$\{index \+ 1\}`\} label=\{`\$\{label\} \$\{index \+ 1\}`\}/);
  assert.match(form, /pointList\('loadingPoints', 'Loading Point'/);
  assert.match(form, /pointList\('unloadingPoints', 'Unloading Point'/);
  assert.match(form, /loadingPoints: \[''\]/);
  assert.match(form, /unloadingPoints: \[''\]/);
  assert.match(form, /MAX_LOAD_POINTS/);
  assert.match(form, /\+ Add Point/);
});

test('Broker and Party cities use autocomplete while their addresses remain regular text inputs', () => {
  const broker = read('./pages/BrokerManagement.jsx');
  const party = read('./pages/PartyManagement.jsx');
  assert.match(broker, /<CityAutocomplete id="city" label="City"/);
  assert.match(broker, /<FormInput id="address" label="Office \/ Garage Address"/);
  assert.match(party, /<CityAutocomplete id="party-city" label="City"/);
  assert.match(party, /<FormInput id="party-address" label="Address"/);
});

test('existing Broker Service Route and Route Enquiry fields retain shared autocomplete', () => {
  const broker = read('./pages/BrokerManagement.jsx');
  const enquiry = read('./pages/RouteSearch.jsx');
  assert.match(broker, /<CityAutocomplete id=\{`\$\{capabilityId\}-\$\{rowId\}-from`\} label="From"/);
  assert.match(broker, /<CityAutocomplete id=\{`\$\{capabilityId\}-\$\{rowId\}-to`\} label="To"/);
  assert.match(enquiry, /label="From City \(Origin\)"/);
  assert.match(enquiry, /label="To City \(Destination\)"/);
  assert.equal((enquiry.match(/<CityAutocomplete/g) || []).length, 2);
});

test('quotation route origin and destination remain string fields with unrestricted entry', () => {
  const quotation = read('./quote/pages/CreateQuotation.jsx');
  assert.match(quotation, /routeFrom: z\.string\(\)/);
  assert.match(quotation, /routeTo: z\.string\(\)/);
  assert.match(quotation, /name=\{`rates\.\$\{index\}\.routeFrom`\} render=\{\(\{ field \}\) => <CityAutocomplete/);
  assert.match(quotation, /name=\{`rates\.\$\{index\}\.routeTo`\} render=\{\(\{ field \}\) => <CityAutocomplete/);
});
