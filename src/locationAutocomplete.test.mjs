import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchIndianLocations } from './utils/locationSearch.mjs';
import { INDIAN_LOCATIONS, INDIAN_STATES } from './data/sampleData.js';
import { INDIA_DISTRICT_LOCATIONS } from './data/indiaDistrictLocations.mjs';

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
  assert.match(broker, /<CityAutocomplete id=\{`\$\{capabilityId\}-\$\{group\._groupId\}-from`\} label=\{`From City/);
  assert.match(broker, /<CityAutocomplete id=\{`\$\{capabilityId\}-\$\{group\._groupId\}-\$\{destination\._destinationId\}-to`\} label=\{`Destination/);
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

const packagedLocations = [...INDIAN_LOCATIONS, ...INDIA_DISTRICT_LOCATIONS, { city: 'Bengaluru', state: 'Karnataka' }];

test('offline location data covers all Indian states/UTs and adds district locations', () => {
  assert.equal(INDIAN_STATES.length, 37);
  assert.equal(INDIA_DISTRICT_LOCATIONS.length, 635);
  assert.equal(new Set(INDIA_DISTRICT_LOCATIONS.map((item) => item.state)).size, 37);
  assert.ok(searchIndianLocations(packagedLocations, 'Muzaffarpur', 2).some((item) => item.state === 'Bihar'));
  assert.ok(searchIndianLocations(packagedLocations, 'Dibrugarh', 2).some((item) => item.state === 'Assam'));
  assert.ok(searchIndianLocations(packagedLocations, 'Kavaratti', 2).some((item) => item.state === 'Lakshadweep'));
  assert.ok(searchIndianLocations(packagedLocations, 'Leh', 2).some((item) => item.state === 'Ladakh'));
});

test('city, small-town, district and alias searches return useful canonical suggestions', () => {
  assert.equal(searchIndianLocations(packagedLocations, 'Bhiw', 2)[0].city, 'Bhiwandi');
  assert.equal(searchIndianLocations(packagedLocations, 'Tirupur', 2)[0].city, 'Tirupur');
  assert.deepEqual(new Set(searchIndianLocations(packagedLocations, 'Muzaff', 2).map((item) => item.city)), new Set(['Muzaffarpur', 'Muzaffarnagar']));
  assert.equal(searchIndianLocations(packagedLocations, 'Bangalore', 2)[0].city, 'Bengaluru');
  assert.equal(searchIndianLocations(packagedLocations, 'Bombay', 2)[0].city, 'Mumbai');
  assert.equal(searchIndianLocations(packagedLocations, 'Calcutta', 2)[0].city, 'Kolkata');
  assert.equal(searchIndianLocations(packagedLocations, '  BENGALURU  ', 2)[0].city, 'Bengaluru');
});

test('duplicate names remain separately disambiguated by state and direct cities outrank state matches', () => {
  const fixtures = [
    { city: 'Springfield', state: 'Gujarat' },
    { city: 'Springfield', state: 'Maharashtra' },
    { city: 'Other City', state: 'Gujarat' },
  ];
  const results = searchIndianLocations(fixtures, 'Springfield', 2);
  assert.deepEqual(results.map(({ city, state }) => `${city}, ${state}`), ['Springfield, Gujarat', 'Springfield, Maharashtra']);
  const ranked = searchIndianLocations([{ city: 'Bihar City', state: 'Bihar' }, { city: 'Bihar', state: 'Uttar Pradesh' }], 'Bihar', 2);
  assert.equal(ranked[0].city, 'Bihar');
});

test('autocomplete results are capped, free-form entry and legacy saved values stay unchanged', () => {
  assert.equal(searchIndianLocations(packagedLocations, 'a', 0, 8).length, 8);
  assert.deepEqual(searchIndianLocations(packagedLocations, 'ABC Transport Godown, Kalher', 2), []);
  const component = read('./components/CityAutocomplete.jsx');
  assert.match(component, /value=\{value \|\| ''\}/);
  assert.match(component, /setSearchValue\(value \|\| ''\)/);
  assert.match(component, /onChange\(city\)/);
  assert.doesNotMatch(component, /LOCATION_ALIASES|canonicalize/);
  // Legacy values remain sourced by the current data/selectors; alias lookup only
  // suppresses that label from suggestions and never rewrites the controlled value.
  assert.ok(INDIAN_LOCATIONS.some((item) => item.city === 'Bangalore'));
});

test('expanded location search stays responsive across repeated lookups', () => {
  const started = performance.now();
  for (let index = 0; index < 1000; index += 1) searchIndianLocations(packagedLocations, 'Muzaff', 2);
  assert.ok(performance.now() - started < 2000, '1000 indexed lookups should complete within two seconds');
  assert.match(read('./components/CityAutocomplete.jsx'), /extraPlaces = EMPTY_EXTRA_PLACES/);
});
