const test = require('node:test');
const assert = require('node:assert/strict');
const { LRParty, Party, ProposalEmailLog, Load } = require('../models');
const { listLRParties, normalizeName } = require('../controllers/lrPartyController');

test('LRParty is a lightweight separate model with normalized unique-name identity', () => {
  assert.equal(LRParty.modelName, 'LRParty');
  assert.equal(LRParty.collection.collectionName, 'lrparties');
  assert.equal(normalizeName('  ABC   Industries '), 'abc industries');
  assert.equal(LRParty.schema.path('normalizedName').options.required, true);
  assert.equal(LRParty.schema.path('contactNumber').options.default, '');
  assert.equal(LRParty.schema.path('email'), undefined);
  assert.equal(LRParty.schema.path('gstin'), undefined);
  assert.equal(LRParty.schema.path('proposalAutomation'), undefined);
});

test('LRParty search uses authenticated list controller query with normalized partial text', async (t) => {
  let filter; let options;
  t.mock.method(LRParty, 'find', (query) => {
    filter = query;
    return { select: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ lean: async () => [{ name: 'CARBON MASTERBATCH PRIVATE LIMITED', contactNumber: '9876543210' }] }) }) }) }) };
  });
  t.mock.method(LRParty, 'countDocuments', async (query) => { options = query; return 1; });
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await listLRParties({ query: { q: '  CAR  ', limit: '8', page: '1' } }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 200);
  assert.equal(filter.normalizedName.test('carbon masterbatch private limited'), true);
  assert.deepEqual(options, filter);
  assert.equal(res.body.data.parties[0].contactNumber, '9876543210');
});

test('LRParty list route requires authenticated Admin or Employee access and offers no destructive endpoints', () => {
  const router = require('../routes/lrPartyRoutes');
  const layers = router.stack.filter((layer) => layer.route);
  assert.deepEqual(layers.map((layer) => `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`), ['GET /']);
  assert.equal(router.stack.some((layer) => layer.name === 'authenticateAny'), true);
});

test('LRParty module remains isolated from main Party and proposal history models', () => {
  assert.notEqual(LRParty.collection, Party.collection);
  assert.notEqual(LRParty.collection, ProposalEmailLog.collection);
  assert.equal(Load.schema.path('consignor.contactNumber').instance, 'String');
  assert.equal(Load.schema.path('consignee.contactNumber').instance, 'String');
});
