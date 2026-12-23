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

test('New Load has a business date separate from operational correction dates', () => {
  assert.match(form, /id="load-entry-business-date" label="Load Date" type="date"/);
  assert.match(form, /loadDate: form\.loadDate/);
  assert.match(form, /localDateInputValue\(\)/);
  assert.match(form, /\{editing && <FormInput id="load-entry-loaded-at"/);
  assert.match(form, /\{editing && <FormInput id="load-entry-unloaded-at"/);
  for (const value of ['load-entry-memo', 'load-entry-${field}-${index + 1}', 'load-entry-eway-number-${index + 1}', 'load-entry-eway-expiry-${index + 1}', 'load-entry-vehicle']) assert.ok(form.includes(value));
  assert.match(form, /<CityAutocomplete id="load-entry-from"/);
  assert.match(form, /<CityAutocomplete id="load-entry-to"/);
});

test('Admin Load Edit exposes operational timestamps while historical records still map safely', () => {
  assert.match(form, /id="load-entry-business-date" label="Load Date" type="date" value=\{form\.loadDate \|\| ''\} onChange=\{\(event\) => set\('loadDate', event\.target\.value\)\}/);
  assert.match(form, /id="load-entry-loaded-at" label="Actual Loading Date" type="date" value=\{form\.loadedAt \|\| ''\} onChange=\{\(event\) => set\('loadedAt', event\.target\.value\)\}/);
  assert.match(form, /id="load-entry-unloaded-at" label="Delivery Date" type="date" value=\{form\.unloadedAt \|\| ''\} onChange=\{\(event\) => set\('unloadedAt', event\.target\.value\)\}/);
  assert.match(form, /LR \/ business date/);
  assert.match(form, /E-Way Bills &amp; Operational Dates/);
  assert.match(edit, /loadedAt|unloadedAt/);
  assert.match(form, /loadService\.update\(load\._id \|\| load\.id, buildLoadEditPayload\(form\)\)/);
});

test('Load Details and registers show dates only and keep the existing status workflow', () => {
  assert.match(workflow, /detail\('Load Date', businessDate\(load\.loadDate\)\)/);
  assert.match(workflow, /detail\('Loaded At', indiaDate\(load\.loadedAt\)\)/);
  assert.match(workflow, /detail\('Delivery Date', indiaDate\(load\.unloadedAt\)\)/);
  assert.doesNotMatch(workflow, /detail\('Delivered At'|detail\('Unloaded At'|Date \/ Time/);
  assert.match(workflow, /'Load Date', 'Loaded At', 'Latest Remark', 'Delivery Date', 'Action'/);
  assert.match(workflow, /const next = load\.status === 'pending_loading' \? 'loaded' : load\.status === 'loaded' \? 'in_transit' : 'completed'/);
  assert.match(workflow, /loadService\.setStatus\(load\._id \|\| load\.id, next\)/);
  assert.doesNotMatch(workflow, /transition-delivery-date|indiaDateDefault/);
  assert.match(workflow, /current server time will be recorded/);
  assert.doesNotMatch(workflow, /type="time"|Actual Load Time|Delivery Time/);
});

test('PDF and WhatsApp retain date-only delivery data and omit operational time labels', () => {
  assert.match(pdf, /\['Load Date', businessDate\(load\.loadDate\)\]/);
  assert.match(pdf, /\['Loaded At', formatIndiaDate\(load\.loadedAt, \{ dateStyle: 'medium' \}\)\]/);
  assert.match(pdf, /\['Delivery Date', formatIndiaDate\(load\.unloadedAt, \{ dateStyle: 'medium' \}\)\]/);
  assert.doesNotMatch(pdf, /Unloaded At|Operational Timing/);
  const datesSection = pdf.slice(pdf.indexOf('const operationalDates'), pdf.indexOf('return [', pdf.indexOf('const operationalDates')));
  assert.doesNotMatch(datesSection, /timeStyle/);
  assert.match(share, /`Delivery Date: \$\{formatIndiaDate\(load\.unloadedAt, \{ dateStyle: 'medium' \}\)\}`/);
  assert.doesNotMatch(share, /Unloaded At|timeStyle/);
  assert.match(pdf, /\['Generated', formatIndiaDate\(now, \{ dateStyle: 'medium', timeStyle: 'short' \}\)\]/);
});

test('timestamps remain authoritative in schema and transitions, and admin updates whitelist validated corrections', () => {
  assert.match(schema, /loadedAt: \{ type: Date, default: null \}/);
  assert.match(schema, /unloadedAt: \{ type: Date, default: null \}/);
  assert.match(controller, /const loadedAt = requestedStatus === 'loaded' \? new Date\(\) : current\.loadedAt/);
  assert.match(controller, /const unloadedAt = requestedStatus === 'completed' \? new Date\(\)/);
  assert.match(controller, /historyEvent\.at = unloadedAt/);
  const generalUpdateBuilder = controller.slice(controller.indexOf('function buildUpdate'), controller.indexOf('async function prepare'));
  assert.match(generalUpdateBuilder, /loadedAt|unloadedAt/);
  assert.match(controller, /Loading Date Updated/);
  assert.match(controller, /Delivery Date Updated/);
  assert.match(controller, /Loading Date cannot be later than Delivery Date/);
  assert.match(controller, /history: \[\.\.\.\(current\.history \|\| \[\]\), historyEvent\]/);
  assert.match(schema, /timestamps: true/);
  assert.match(service, /async markDelivered\(id\)/);
});

test('Load history and manual remark timestamps remain user-visible activity dates', () => {
  assert.match(workflow, /indiaDateTime\(presentation\.occurredAt\)/);
  assert.match(workflow, /const activityEntries = loadActivityEntries\(load\.history, load\.remarks\)/);
  assert.match(workflow, /metadata\.join\(' · '\)/);
  assert.doesNotMatch(workflow, /Load Updates \/ Remarks/);
});
