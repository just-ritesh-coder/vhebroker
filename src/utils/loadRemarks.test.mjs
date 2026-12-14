import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_LOAD_REMARK_LENGTH, createLoadRemarkRequest, newestFirstRemarks, validateLoadRemark } from './loadRemarks.mjs';

test('Load remark validation rejects empty, whitespace-only and over-limit text', () => {
  assert.ok(validateLoadRemark(''));
  assert.ok(validateLoadRemark('  \n '));
  assert.equal(validateLoadRemark('x'.repeat(MAX_LOAD_REMARK_LENGTH)), '');
  assert.ok(validateLoadRemark('x'.repeat(MAX_LOAD_REMARK_LENGTH + 1)));
});

test('Load remark request targets the existing endpoint and sends only trimmed text', () => {
  const request = createLoadRemarkRequest('load-123', '  Driver reached Pune.  ');
  assert.equal(request.endpoint, '/loads/load-123/remarks');
  assert.equal(request.options.method, 'POST');
  assert.deepEqual(JSON.parse(request.options.body), { text: 'Driver reached Pune.' });
});

test('remarks display newest first without mutating the API response array', () => {
  const oldest = { text: 'Old', createdAt: '2026-12-14T04:00:00.000Z' };
  const newest = { text: 'New', createdAt: '2026-12-14T05:00:00.000Z' };
  const source = [oldest, newest];
  assert.deepEqual(newestFirstRemarks(source), [newest, oldest]);
  assert.deepEqual(source, [oldest, newest]);
  assert.deepEqual(newestFirstRemarks(undefined), []);
});
