import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_LOAD_REMARK_LENGTH, createLoadRemarkRequest, createLoadRemarkRequestId, latestLoadRemark, newestFirstRemarks, validateLoadRemark } from './loadRemarks.mjs';

test('Load remark validation rejects empty, whitespace-only and over-limit text', () => {
  assert.ok(validateLoadRemark(''));
  assert.ok(validateLoadRemark('  \n '));
  assert.equal(validateLoadRemark('x'.repeat(MAX_LOAD_REMARK_LENGTH)), '');
  assert.ok(validateLoadRemark('x'.repeat(MAX_LOAD_REMARK_LENGTH + 1)));
});

test('Load remark request targets the existing endpoint and sends trimmed text with a stable idempotency key', () => {
  const request = createLoadRemarkRequest('load-123', '  Driver reached Pune.  ', 'remark-request-1');
  assert.equal(request.endpoint, '/loads/load-123/remarks');
  assert.equal(request.options.method, 'POST');
  assert.deepEqual(JSON.parse(request.options.body), { text: 'Driver reached Pune.', requestId: 'remark-request-1' });
  assert.match(createLoadRemarkRequestId(), /^[\w-]{8,100}$/);
});

test('remarks display newest first without mutating the API response array', () => {
  const oldest = { text: 'Old', createdAt: '2026-12-14T04:00:00.000Z' };
  const newest = { text: 'New', createdAt: '2026-12-14T05:00:00.000Z' };
  const source = [oldest, newest];
  assert.deepEqual(newestFirstRemarks(source), [newest, oldest]);
  assert.deepEqual(source, [oldest, newest]);
  assert.deepEqual(newestFirstRemarks(undefined), []);
});

test('Latest Remark selects only the newest user remark and handles an empty remark list', () => {
  const oldest = { text: 'Truck dispatched', createdAt: '2026-12-14T04:00:00.000Z' };
  const newest = { text: 'Reached destination', createdAt: '2026-12-14T05:00:00.000Z' };
  assert.equal(latestLoadRemark(undefined), null);
  assert.equal(latestLoadRemark([]), null);
  assert.equal(latestLoadRemark([oldest]), oldest);
  assert.equal(latestLoadRemark([oldest, newest]), newest);
});

test('historical missing remark timestamps safely fall back to append order', () => {
  const remarks = [{ text: 'Earlier' }, { text: 'Latest' }];
  assert.equal(latestLoadRemark(remarks).text, 'Latest');
  assert.equal(latestLoadRemark([{ text: 'Legacy' }, { text: 'Timed', createdAt: '2026-12-14T05:00:00Z' }]).text, 'Timed');
});
