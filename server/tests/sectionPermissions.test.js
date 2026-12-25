const test = require('node:test');
const assert = require('node:assert/strict');
const { SECTION_REGISTRY, invalidSectionPermissions, normalizeSectionPermissions, requireSectionAccess } = require('../config/sectionPermissions');

function response() { return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }

test('section registry contains only stable application sections and normalizes to default deny', () => {
  assert.ok(SECTION_REGISTRY.some((section) => section.key === 'lr_management'));
  assert.deepEqual(normalizeSectionPermissions(undefined), []);
  assert.deepEqual(normalizeSectionPermissions(['lr_management', 'lr_management', 'unknown']), ['lr_management']);
  assert.deepEqual(invalidSectionPermissions(['lr_management', 'unknown']), ['unknown']);
});

test('section middleware allows employee reads but requires assignment for writes', () => {
  const gate = requireSectionAccess('broker_management'); let called = 0;
  gate({ admin: { _id: 'admin' } }, response(), () => { called += 1; });
  gate({ method: 'GET', employee: { sectionPermissions: [] } }, response(), () => { called += 1; });
  gate({ method: 'PUT', employee: { sectionPermissions: ['broker_management'] } }, response(), () => { called += 1; });
  const denied = response(); gate({ method: 'POST', employee: { sectionPermissions: [] } }, denied, () => { called += 1; });
  const malformed = response(); gate({ method: 'PATCH', employee: { sectionPermissions: ['unknown'] } }, malformed, () => { called += 1; });
  assert.equal(called, 3); assert.equal(denied.statusCode, 403); assert.equal(malformed.statusCode, 403);
});

test('unknown permission keys cannot create an authorization middleware', () => {
  assert.throws(() => requireSectionAccess('not_a_real_section'), /Unknown section permission/);
});
