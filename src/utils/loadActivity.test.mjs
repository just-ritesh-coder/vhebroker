import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadActivityEntries, loadActivityPresentation } from './loadActivity.mjs';

test('Activity combines system events and each saved remark exactly once, newest first', () => {
  const history = [
    { _id: 'created-id', event: 'created', at: '2026-12-18T10:00:00.000Z', accountType: 'admin' },
    { _id: 'transit-id', event: 'marked_in_transit', at: '2026-12-18T11:00:00.000Z', accountType: 'employee' },
  ];
  const remarks = [
    { _id: 'remark-a', text: 'Reached unloading point', createdAt: '2026-12-18T12:00:00.000Z', accountType: 'admin' },
    { _id: 'remark-b', text: 'Traffic near Nashik', createdAt: '2026-12-18T10:30:00.000Z', accountType: 'employee' },
  ];
  const entries = loadActivityEntries(history, remarks);
  assert.deepEqual(entries.map(({ kind, event, text }) => [kind, event, text]), [
    ['remark', 'remark_added', 'Reached unloading point'],
    ['system', 'marked_in_transit', undefined],
    ['remark', 'remark_added', 'Traffic near Nashik'],
    ['system', 'created', undefined],
  ]);
  assert.equal(entries.filter((entry) => entry.kind === 'remark').length, remarks.length);
  assert.deepEqual(entries.filter((entry) => entry.kind === 'remark').map((entry) => entry.activityId), ['remark:remark-a', 'remark:remark-b']);
});

test('POD events remain system activity and never become Latest Remark', () => {
  const history = [{ event: 'pod_uploaded', podFilename: 'delivery.pdf', displayName: 'Ravi', accountType: 'employee', at: '2026-12-18T12:00:00Z' }];
  const entries = loadActivityEntries(history, []);
  assert.equal(loadActivityPresentation(entries[0]).title, 'POD Uploaded');
  assert.equal(loadActivityPresentation(entries[0]).text, 'delivery.pdf');
  assert.equal(entries[0].kind, 'system');
  assert.equal(entries.filter((entry) => entry.kind === 'remark').length, 0);
});

test('Remark Activity retains actor, server timestamp, and multiline/special text as plain text data', () => {
  const remark = { _id: 'remark-1', text: '<script>\nDriver reached Nashik & called', createdBy: 'employee-id', displayName: 'Ritesh', accountType: 'employee', createdAt: '2026-12-18T15:05:00.000Z' };
  const [activity] = loadActivityEntries([], [remark]);
  assert.equal(activity.event, 'remark_added');
  assert.equal(activity.text, remark.text);
  assert.equal(activity.user, undefined);
  assert.equal(activity.createdBy, 'employee-id');
  assert.equal(activity.displayName, 'Ritesh');
  assert.equal(activity.occurredAt, remark.createdAt);
});

test('historical remarks without IDs or actor fields and Loads without Activity arrays remain safe', () => {
  const oldRemark = { text: 'Old update', createdAt: '2026-12-01T00:00:00.000Z' };
  const entries = loadActivityEntries([{ event: 'created' }], [oldRemark]);
  assert.equal(entries.length, 2);
  assert.equal(entries.find((entry) => entry.kind === 'remark').text, 'Old update');
  assert.match(entries.find((entry) => entry.kind === 'remark').activityId, /^remark:/);
  assert.deepEqual(loadActivityEntries(undefined, undefined), []);
});

test('Activity presentation structures system actions and only shows available actor metadata', () => {
  const system = loadActivityPresentation({ kind: 'system', event: 'marked_in_transit', displayName: 'Ritesh', accountType: 'employee', occurredAt: '2026-12-22T04:00:00Z' });
  assert.equal(system.title, 'Marked In Transit');
  assert.equal(system.actor, 'Ritesh');
  assert.equal(system.role, 'Employee');
  const oldText = loadActivityPresentation({ kind: 'system', event: `marked in transit by veer hanuman \u00c2· 19 Dec 2026, 7:10 pm` });
  assert.equal(oldText.title, 'Marked In Transit');
  assert.equal(oldText.actor, 'veer hanuman');
  assert.equal(oldText.legacyTime, '19 Dec 2026, 7:10 pm');
  const noActor = loadActivityPresentation({ kind: 'system', event: 'edited', occurredAt: '2026-12-22T04:00:00Z' });
  assert.equal(noActor.actor, '');
  assert.equal(noActor.role, '');
});

test('Activity ordering uses valid timestamps first and append order for legacy missing timestamps', () => {
  const entries = loadActivityEntries([{ event: 'created' }, { event: 'edited' }], [{ text: 'Timed', createdAt: '2026-12-22T04:00:00Z' }]);
  assert.deepEqual(entries.map((entry) => entry.kind), ['remark', 'system', 'system']);
  assert.deepEqual(entries.slice(1).map((entry) => entry.event), ['edited', 'created']);
});

test('Load Details renders Activity from the single remark source with wrapping plain text', () => {
  const page = readFileSync(new URL('../pages/LoadManagementWorkflow.jsx', import.meta.url), 'utf8');
  assert.match(page, /loadActivityEntries\(load\.history, load\.remarks\)/);
  assert.match(page, /presentation\.title/);
  assert.match(page, /presentation\.text/);
  assert.match(page, /metadata\.join\(' · '\)/);
  assert.doesNotMatch(page, /history\.map\([\s\S]*?remarks\.map\(/);
});
