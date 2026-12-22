import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadActivityEntries } from './utils/loadActivity.mjs';

const source = readFileSync(new URL('./pages/LoadManagementWorkflow.jsx', import.meta.url), 'utf8');

test('Load Details shows the latest saved remark beside status details and offers Add or Update Remark', () => {
  assert.match(source, /const latestRemark = latestLoadRemark\(load\.remarks\)/);
  assert.match(source, /<b className="text-slate-500">Latest Remark<\/b>/);
  assert.match(source, /latestRemark\?\.text \|\| 'No remark added'/);
  assert.match(source, /latestRemark \? 'Update Remark' : 'Add Remark'/);
});

test('remark dialog starts blank and preserves existing remarks by appending through the existing service', () => {
  assert.match(source, /function openRemarkDialog\(\) \{\s*setRemarkText\(''\)/);
  assert.match(source, /loadService\.addRemark\(load\._id \|\| load\.id, text, remarkRequest\.current\.requestId\)/);
  assert.match(source, /Existing remarks remain unchanged/);
  assert.match(source, /onRemarkAdded\(updatedLoad\)/);
});

test('remark history remains combined with system activity and retains actor and server timestamp display', () => {
  const remarks = [{ _id: 'r1', text: 'Reached site', createdAt: '2026-12-21T03:00:00Z', displayName: 'Worker', accountType: 'employee' }];
  const entries = loadActivityEntries([{ event: 'status_changed', createdAt: '2026-12-21T02:00:00Z' }], remarks);
  assert.deepEqual(entries.map((entry) => entry.kind), ['remark', 'system']);
  assert.equal(entries[0].text, remarks[0].text);
  assert.match(source, /loadActivityPresentation\(item\)/);
  assert.match(source, /metadata\.join\(' · '\)/);
  assert.match(source, /indiaDateTime\(presentation\.occurredAt\)/);
  assert.match(source, /latestLoadRemark\(load\.remarks\)/);
  assert.doesNotMatch(source, /latestLoadRemark\(load\.history/);
});
