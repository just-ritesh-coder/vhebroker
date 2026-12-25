import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SECTION_REGISTRY, normalizeSectionPermissions } from './utils/sectionPermissions.mjs';

test('frontend section registry and default-deny normalization are centralized', () => {
  assert.ok(SECTION_REGISTRY.some((section) => section.key === 'broker_management'));
  assert.deepEqual(normalizeSectionPermissions(['lr_management', 'lr_management', 'unknown']), ['lr_management']);
  assert.deepEqual(normalizeSectionPermissions(undefined), []);
});

test('frontend routes remain readable for employees while section permissions govern writes', () => {
  const app = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');
  const sidebar = readFileSync(new URL('./layouts/Sidebar.jsx', import.meta.url), 'utf8');
  assert.match(app, /function SectionRoute/);
  assert.match(app, /Navigate to="\/access-pending"/);
  assert.match(sidebar, /const items = quoteMode/);
});
