import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadCreatedTargetId } from './utils/loadCreatedTarget.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const workflow = read('./pages/LoadManagementWorkflow.jsx');
const form = read('./components/LoadEntryForm.jsx');
const createController = read('../server/controllers/loadController.js');

test('created Load target retains only the real persisted identifier', () => {
  assert.equal(loadCreatedTargetId({ _id: 'load-real-id', lrNumber: 'LR-1', memoNumber: 'MEMO-1' }), 'load-real-id');
  assert.equal(loadCreatedTargetId({ id: 'load-id-alias' }), 'load-id-alias');
  assert.equal(loadCreatedTargetId({ lrNumber: 'LR-1', memoNumber: 'MEMO-1' }), '');
});

test('View Load appears only for successful creation and opens details through the existing fresh-fetch flow', () => {
  assert.match(workflow, /createdLoadId && <div role="status"/);
  assert.match(workflow, /onClick=\{\(\) => openLoad\(\{ _id: createdLoadId \}\)\}>View Load/);
  assert.match(workflow, /function openLoad\(load\) \{ loadService\.getById\(load\._id \|\| load\.id\)\.then\(setSelected\)/);
  assert.match(workflow, /<Modal isOpen=\{Boolean\(selected\)\}[^]*<LoadDetails load=\{selected\}/);
});

test('form reset is separate from created identity; a later attempt clears the old target before creating', () => {
  assert.match(form, /onCreateStarted\?\.\(\);/);
  assert.match(form, /const createdLoad = await loadService\.create\(data\)/);
  assert.match(form, /setForm\(EMPTY\); setErrors\(\{\}\); onClose\(\); onCreated\?\.\(createdLoad\)/);
  assert.match(workflow, /onCreateStarted=\{\(\) => setCreatedLoadId\(''\)\}/);
  assert.match(workflow, /onCreated=\{rememberCreatedLoad\}/);
  assert.match(workflow, /setCreatedLoadId\(loadCreatedTargetId\(load\)\)/);
});

test('backend create response returns the saved Load with its real identifier and saves LRParty/LRBroker snapshots', () => {
  assert.match(createController, /const load = await Load\.create\(data\)/);
  assert.match(createController, /res\.status\(201\)\.json\(\{ success: true, message: 'Load created successfully', data: load/);
  assert.match(form, /lrBroker: \{ name: form\.lrBroker\.name\.trim\(\), contactNumber: form\.lrBroker\.contactNumber\.trim\(\) \}/);
  assert.doesNotMatch(form.slice(form.indexOf('const data = {'), form.indexOf('await loadService.create(data)')), /customBroker|brokerMode|brokerService/);
  assert.match(form, /consignor: \{ name: form\.consignor\.name\.trim\(\), contactNumber: form\.consignor\.contactNumber\.trim\(\) \}/);
  assert.match(form, /consignee: \{ name: form\.consignee\.name\.trim\(\), contactNumber: form\.consignee\.contactNumber\.trim\(\) \}/);
  assert.match(createController, /await saveLoadParties\(load, createdLRParties\)/);
  assert.match(createController, /await saveLoadBroker\(load, createdLRBrokers\)/);
  assert.match(form, /memoNumber: form\.memoNumber\.trim\(\)/);
});
