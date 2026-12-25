import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('./LoadManagementWorkflow.jsx', import.meta.url), 'utf8');
const service = readFileSync(new URL('../services/loadService.js', import.meta.url), 'utf8');
const routes = readFileSync(new URL('../../server/routes/loadRoutes.js', import.meta.url), 'utf8');

test('LR delete UI is Admin-only and requires an explicit confirmation modal', () => {
  assert.match(page, /isAdmin && <SecondaryButton[^>]*onClick=\{\(\) => onDelete\(load\)\}/);
  assert.match(page, /function DeleteLoadDialog\(\{ load, onClose, onConfirm, saving, error \}\)/);
  assert.match(page, /Delete LR \/ Load\?/);
  assert.match(page, /This action cannot be undone/);
  assert.match(page, /disabled=\{saving \|\| hasPods\} onClick=\{onConfirm\}/);
});

test('successful LR deletion updates list state and closes the selected detail', () => {
  assert.match(page, /await loadService\.delete\(id\)/);
  assert.match(page, /setLoads\(\(current\) => current\.filter/);
  assert.match(page, /setTotal\(\(current\) => Math\.max\(0, current - 1\)\)/);
  assert.match(page, /if \(String\(selected\?\._id/);
  assert.match(page, /LR deleted successfully\./);
});

test('frontend service and backend route use the Admin-protected DELETE endpoint', () => {
  assert.match(service, /request\(`\/loads\/\$\{id\}`, \{ method: 'DELETE' \}\)/);
  assert.match(routes, /router\.delete\('\/:id', requireAdmin, deleteLoad\)/);
});
