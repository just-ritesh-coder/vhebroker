import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('New Load exposes Existing, Custom Broker, and optional No Broker modes', () => {
  const form = read('./components/LoadEntryForm.jsx');
  assert.match(form, /aria-label="Broker selection mode"/);
  assert.match(form, />Existing<\/button>/);
  assert.match(form, />Custom Broker<\/button>/);
  assert.match(form, />No Broker<\/button>/);
  assert.match(form, /label="Existing Broker" kind="broker"/);
});

test('Custom Broker Name and Contact are free text fields and only active custom data is submitted', () => {
  const form = read('./components/LoadEntryForm.jsx');
  assert.match(form, /label="Broker Name" required/);
  assert.match(form, /label="Broker Contact" type="tel" inputMode="tel"/);
  assert.match(form, /form\.brokerMode === 'custom' \? \{ customBroker:/);
  assert.match(form, /form\.brokerMode === 'existing' && form\.broker \? \{ broker: form\.broker \} : \{\}/);
  assert.match(form, /mode, broker: '', brokerName: ''/);
  assert.doesNotMatch(form, /brokerService\.create\(/);
  assert.doesNotMatch(form, /partyService\.(create|update)\(/);
});

test('Load details, registers, PDF, and WhatsApp use snapshots without needing a master Broker ID', () => {
  const details = read('./pages/LoadManagementWorkflow.jsx');
  const list = read('./pages/LoadManagementWorkflow.jsx');
  const pdf = read('./utils/loadDocument.mjs');
  const whatsapp = read('./utils/loadWhatsApp.mjs');
  assert.match(details, /detail\('Broker Name', broker\.name \|\| broker\.companyName\)/);
  assert.match(list, /load\.brokerSnapshot\?\.companyName \|\| load\.brokerSnapshot\?\.name/);
  assert.match(pdf, /\['Broker Name', value\(broker\.name\)\]/);
  assert.match(whatsapp, /broker\.companyName \|\| broker\.name/);
  assert.match(whatsapp, /present\(broker\.mobile\)/);
});
