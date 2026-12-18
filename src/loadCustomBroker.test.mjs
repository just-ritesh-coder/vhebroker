import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('New and Edit Load use LRBroker autocomplete while Load Details has no Broker management flow', () => {
  const form = read('./components/LoadEntryForm.jsx');
  assert.match(form, /<LRBrokerAutocomplete value=\{form\.lrBroker\}/);
  assert.match(form, /Search saved Brokers or type a new name/);
  assert.doesNotMatch(form, /Existing Broker|Custom Broker|brokerMode|brokerService|PartyPicker/);
});

test('Load edit sends snapshot-only Broker changes and never submits main Broker selection modes', () => {
  const form = read('./components/LoadEntryForm.jsx');
  const edit = read('./utils/loadEdit.mjs');
  const submit = form.slice(form.indexOf('const data = {'), form.indexOf('await loadService.create(data)'));
  assert.match(form, /label htmlFor="load-entry-lr-broker-name"[^>]*>Broker Name/);
  assert.match(form, /id="load-entry-lr-broker-contact" label="Contact Number" type="tel" inputMode="tel"/);
  assert.match(submit, /lrBroker: \{ name: form\.lrBroker\.name\.trim\(\), contactNumber: form\.lrBroker\.contactNumber\.trim\(\) \}/);
  assert.doesNotMatch(submit, /customBroker|brokerMode|brokerService/);
  assert.match(edit, /form\.brokerSnapshotChanged[\s\S]*lrBroker:/);
  assert.match(edit, /brokerSnapshotOriginal/);
  assert.doesNotMatch(form, /brokerService\.create\(/);
  assert.doesNotMatch(form, /partyService\.(create|update)\(/);
});

test('Load details, registers, PDF, and WhatsApp use snapshots without needing a master Broker ID', () => {
  const details = read('./pages/LoadManagementWorkflow.jsx');
  const list = read('./pages/LoadManagementWorkflow.jsx');
  const pdf = read('./utils/loadDocument.mjs');
  const whatsapp = read('./utils/loadWhatsApp.mjs');
  assert.match(details, /detail\('Broker Name', broker\.name \|\| broker\.companyName \|\| 'No Broker'\)/);
  assert.match(details, /detail\('Broker Contact', broker\.mobile\)/);
  assert.doesNotMatch(details, /Add Broker|Change Broker|Edit Broker|Remove Broker|BrokerAssignmentDialog/);
  assert.match(list, /load\.brokerSnapshot\?\.companyName \|\| load\.brokerSnapshot\?\.name/);
  assert.match(pdf, /\['Broker Name', value\(broker\.name\)\]/);
  assert.match(whatsapp, /broker\.companyName \|\| broker\.name/);
  assert.match(whatsapp, /present\(broker\.mobile\)/);
});
