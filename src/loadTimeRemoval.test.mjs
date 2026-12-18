import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const form = read('./components/LoadEntryForm.jsx');
const workflow = read('./pages/LoadManagementWorkflow.jsx');
const edit = read('./utils/loadEdit.mjs');
const service = read('./services/loadService.js');
const pdf = read('./utils/loadDocument.mjs');
const share = read('./utils/loadWhatsApp.mjs');
const schema = read('../server/models/Load.js');
const controller = read('../server/controllers/loadController.js');

test('New Load keeps its date and regular fields but removes Load and Unload time inputs and payload timestamps', () => {
  assert.match(form, /id="load-entry-date" label="Load Date" type="date"/);
  assert.doesNotMatch(form, /load-entry-time|load-entry-unload-date|load-entry-unload-time|type="time"/);
  assert.doesNotMatch(form, /loadedAt:|unloadedAt:|loadTime|unloadTime/);
  for (const value of ['load-entry-memo', 'load-entry-loading', 'load-entry-unloading', 'load-entry-eway', 'load-entry-vehicle']) assert.ok(form.includes(value));
  assert.match(form, /<CityAutocomplete id="load-entry-from"/);
  assert.match(form, /<CityAutocomplete id="load-entry-to"/);
  assert.match(form, /loadDate: form\.loadDate/);
});

test('general Load Edit hides and omits operational timestamps while historical records still map safely', () => {
  assert.match(form, /!editing && <FormInput id="load-entry-date"/);
  assert.doesNotMatch(form, /load-entry-time|load-entry-unload-date|load-entry-unload-time|type="time"/);
  assert.doesNotMatch(edit, /loadedAt|unloadedAt|loadTime|unloadTime/);
  assert.match(form, /loadService\.update\(load\._id \|\| load\.id, buildLoadEditPayload\(form\)\)/);
});

test('Load Details and registers show dates only and keep the existing status workflow', () => {
  assert.match(workflow, /detail\('Load Date', indiaDate\(load\.loadedAt\)\)/);
  assert.match(workflow, /detail\('Delivery Date', indiaDate\(load\.unloadedAt\)\)/);
  assert.doesNotMatch(workflow, /detail\('Loaded At'|detail\('Delivered At'|detail\('Unloaded At'|Date \/ Time/);
  assert.match(workflow, /'Load Date', 'Delivery Date', 'Action'/);
  assert.match(workflow, /const next = load\.status === 'pending_loading' \? 'loaded' : load\.status === 'loaded' \? 'in_transit' : 'completed'/);
  assert.match(workflow, /loadService\.setStatus\(load\._id \|\| load\.id, next\)/);
  assert.match(workflow, /label="Delivery Date" type="date"/);
  assert.doesNotMatch(workflow, /type="time"|Actual Load Time|Delivery Time/);
});

test('PDF and WhatsApp retain date-only delivery data and omit operational time labels', () => {
  assert.match(pdf, /\['Load Date', formatIndiaDate\(load\.loadedAt, \{ dateStyle: 'medium' \}\)\]/);
  assert.match(pdf, /\['Delivery Date', formatIndiaDate\(load\.unloadedAt, \{ dateStyle: 'medium' \}\)\]/);
  assert.doesNotMatch(pdf, /Loaded At|Unloaded At|Operational Timing/);
  const datesSection = pdf.slice(pdf.indexOf('const operationalDates'), pdf.indexOf('return [', pdf.indexOf('const operationalDates')));
  assert.doesNotMatch(datesSection, /timeStyle/);
  assert.match(share, /`Delivery Date: \$\{formatIndiaDate\(load\.unloadedAt, \{ dateStyle: 'medium' \}\)\}`/);
  assert.doesNotMatch(share, /Unloaded At|timeStyle/);
  assert.match(pdf, /\['Generated', formatIndiaDate\(now, \{ dateStyle: 'medium', timeStyle: 'short' \}\)\]/);
});

test('timestamps remain in schema and transition history, while general updates do not whitelist them', () => {
  assert.match(schema, /loadedAt: \{ type: Date, default: null \}/);
  assert.match(schema, /unloadedAt: \{ type: Date, default: null \}/);
  assert.match(controller, /const loadedAt = requestedStatus === 'loaded' \? new Date\(\) : current\.loadedAt/);
  assert.match(controller, /const unloadedAt = requestedStatus === 'completed' \? parseDeliveryDate\(req\.body\)/);
  assert.match(controller, /historyEvent\.at = unloadedAt/);
  const generalUpdateBuilder = controller.slice(controller.indexOf('function buildUpdate'), controller.indexOf('async function prepare'));
  assert.doesNotMatch(generalUpdateBuilder, /loadedAt|unloadedAt/);
  assert.match(controller, /history: \[\.\.\.\(current\.history \|\| \[\]\), historyEvent\]/);
  assert.match(schema, /timestamps: true/);
  assert.match(service, /async markDelivered\(id, deliveryDate\)/);
});

test('Load history and manual remark timestamps remain user-visible activity dates', () => {
  assert.match(workflow, /indiaDateTime\(item\.occurredAt\)/);
  assert.match(workflow, /indiaDateTime\(remark\.createdAt\)/);
  assert.match(workflow, /Load Updates \/ Remarks/);
});
