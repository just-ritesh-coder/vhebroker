const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizePartySnapshots, loadPartySnapshots, mirrorPartySnapshots, MAX_LOAD_PARTIES } = require('../utils/loadParties');
const { validateBody, listQuery } = require('../controllers/loadController');

test('server validates party arrays, normalizes text, enforces fifteen entries and rejects malformed shapes', () => {
  assert.equal(normalizePartySnapshots([{ party: null, name: ' Sender ', contactNumber: ' 123 ' }]).value[0].name, 'Sender');
  assert.equal(normalizePartySnapshots(Array.from({ length: MAX_LOAD_PARTIES }, (_, index) => ({ name: `Party ${index}` }))).value.length, 15);
  assert.match(normalizePartySnapshots(Array.from({ length: 16 }, () => ({ name: 'Party' }))).error, /at most 15/);
  assert.ok(normalizePartySnapshots({ name: 'not array' }).error);
  assert.ok(normalizePartySnapshots([['unsafe']]).error);
  assert.ok(normalizePartySnapshots([{ name: 'Party', unexpected: true }]).error);
  assert.ok(normalizePartySnapshots([{ name: 42 }]).error);
  assert.ok(validateBody({ consignors: [{ name: 'A' }] }, true).consignors === undefined);
  assert.ok(validateBody({ consignors: 'not an array' }, true).consignors);
});

test('server omits blank rows, rejects duplicate saved identities and mirrors first party for legacy records', () => {
  const clean = normalizePartySnapshots([{ name: 'First' }, {}, { name: 'Second' }]);
  assert.deepEqual(clean.value.map((party) => party.name), ['First', 'Second']);
  assert.ok(normalizePartySnapshots([{ party: 'abc' }, { party: 'abc' }]).error);
  const load = { consignor: { party: 'old', name: 'Legacy', contactNumber: '1' }, consignors: [] };
  assert.equal(loadPartySnapshots(load, 'consignors', 'consignor')[0].name, 'Legacy');
  assert.deepEqual(mirrorPartySnapshots([{ party: null, name: 'First', contactNumber: '' }, { name: 'Second' }]), { party: null, name: 'First', contactNumber: '' });
});

test('Load search includes secondary consignor and consignee names', () => {
  const query = listQuery({ query: { q: 'Second' } });
  assert.ok(query.$or.some((entry) => entry['consignors.name']));
  assert.ok(query.$or.some((entry) => entry['consignees.name']));
});
