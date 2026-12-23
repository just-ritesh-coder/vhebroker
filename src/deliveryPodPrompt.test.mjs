import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { markDeliveredAndOfferPod } from './utils/deliveryPodPrompt.mjs';

const workflow = readFileSync(new URL('./pages/LoadManagementWorkflow.jsx', import.meta.url), 'utf8');

test('successful delivery completes before opening the optional POD choice', async () => {
  const completedLoad = { id: 'load-1', status: 'completed' };
  const calls = [];
  const result = await markDeliveredAndOfferPod({
    loadId: 'load-1',
    markDelivered: async (id) => { calls.push(`delivered:${id}`); return completedLoad; },
    onDelivered: async (load) => { calls.push(`offer:${load.status}`); },
  });
  assert.equal(result, completedLoad);
  assert.deepEqual(calls, ['delivered:load-1', 'offer:completed']);
});

test('failed delivery never opens or invokes the POD upload choice', async () => {
  const calls = [];
  await assert.rejects(markDeliveredAndOfferPod({
    loadId: 'load-1',
    markDelivered: async () => { calls.push('delivery-attempt'); throw new Error('delivery failed'); },
    onDelivered: () => calls.push('offer'),
  }), /delivery failed/);
  assert.deepEqual(calls, ['delivery-attempt']);
});

test('post-delivery choices reuse the same uploader and keep later POD actions intact', () => {
  assert.match(workflow, /Upload POD Now/);
  assert.match(workflow, /Complete Without POD/);
  assert.match(workflow, /onChange=\{\(event\) => uploadPods\(postDeliveryLoad, event\)\}/);
  assert.match(workflow, /onUploadPods=\{uploadPods\}/);
  assert.match(workflow, /await loadService\.uploadPod\(loadId, file\)/);
  assert.match(workflow, /accept="application\/pdf,image\/jpeg,image\/png,\.pdf,\.jpg,\.jpeg,\.png"/);
  assert.match(workflow, /setPostDeliveryLoad\(\(current\) => String\(current\?\._id \|\| current\?\.id \|\| ''\) === String\(loadId\) \? null : current\)/);
  assert.match(workflow, /onClick=\{\(\) => setPostDeliveryLoad\(null\)\}>Complete Without POD/);
  assert.match(workflow, /openOrDownloadPod\(load\._id \|\| load\.id, pod\.id, 'view'\)/);
  assert.match(workflow, /openOrDownloadPod\(load\._id \|\| load\.id, pod\.id, 'download'\)/);
  assert.match(workflow, /isAdmin && <SecondaryButton onClick=\{async \(\) => \{ if \(!window\.confirm/);
});

test('delivery prompt is queued only by successful Mark Delivered completion', () => {
  assert.match(workflow, /onTransition=\{setTransition\}/);
  assert.match(workflow, /canMarkLoadDelivered\(load\).*?onClick=\{\(\) => setTransition\(load\)\}/);
  assert.match(workflow, /await markDeliveredAndOfferPod\(\{[\s\S]*?onDelivered: \(completedLoad\) => onComplete\(completedLoad, true\)/);
  assert.match(workflow, /if \(delivered && response\) setPostDeliveryLoad\(response\)/);
  assert.match(workflow, /if \(error\.status === 409\) onComplete\(\)/);
  const uploadCatch = workflow.slice(workflow.indexOf('async function uploadPods(load, event)'), workflow.indexOf('function handleTransitionComplete'));
  assert.match(uploadCatch, /catch \(error\)[\s\S]*toast\(error\.message \|\| 'Unable to upload POD/);
  assert.doesNotMatch(uploadCatch, /markDelivered|setStatus/);
});
