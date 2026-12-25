const test = require('node:test');
const assert = require('node:assert/strict');
const {
  APPROVED_ATLAS_DATABASE,
  APPROVED_ATLAS_HOSTS,
  validateLocalDatabaseUri,
} = require('../config/localDatabaseGuard');

const approvedHost = 'vhe.dppxrdc.mongodb.net';
const syntheticUri = (host, database = APPROVED_ATLAS_DATABASE) => `mongodb+srv://synthetic-user:synthetic-password@${host}/${database}?retryWrites=true`;

test('allows localhost development databases and the exact approved Atlas SRV target', () => {
  assert.equal(validateLocalDatabaseUri('mongodb://127.0.0.1:27017/vhe_tbms_dev', { allowApprovedAtlas: true }), null);
  assert.equal(APPROVED_ATLAS_HOSTS.size, 1);
  assert.equal(validateLocalDatabaseUri(syntheticUri(approvedHost), { allowApprovedAtlas: true }), null);
});

test('rejects production database names, unauthorized hosts and VHE-Q remote connections', () => {
  assert.match(validateLocalDatabaseUri(syntheticUri(approvedHost, 'vhebroker'), { allowApprovedAtlas: true }), /rejected/i);
  assert.match(validateLocalDatabaseUri(syntheticUri('production.example.invalid'), { allowApprovedAtlas: true }), /rejected/i);
  assert.match(validateLocalDatabaseUri(syntheticUri(approvedHost), { allowApprovedAtlas: false }), /rejected/i);
});

test('rejects malformed, unsupported and missing-database MongoDB URIs', () => {
  for (const value of ['not-a-uri', 'https://example.invalid/vhebroker_dev_118', 'mongodb+srv://vhe.dppxrdc.mongodb.net']) {
    assert.match(validateLocalDatabaseUri(value, { allowApprovedAtlas: true }), /rejected/i);
  }
});

test('rejects a production URI even when local development is explicitly allowed', () => {
  assert.match(validateLocalDatabaseUri('mongodb+srv://prod-user:prod-password@prod.example.mongodb.net/vhebroker', { allowApprovedAtlas: true }), /rejected/i);
});

test('guard decisions do not include URI credentials or connection strings', () => {
  const secret = 'synthetic-secret-that-must-not-appear';
  const result = validateLocalDatabaseUri(`mongodb+srv://user:${secret}@unauthorized.example.invalid/vhebroker_dev_118`, { allowApprovedAtlas: true });
  assert.doesNotMatch(result, new RegExp(secret));
  assert.doesNotMatch(result, /mongodb\+srv|unauthorized\.example/i);
});
