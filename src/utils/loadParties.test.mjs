import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanLoadParties, duplicateLoadPartyIndexes, loadPartiesFromRecord } from './loadParties.mjs';

test('legacy singular party snapshots hydrate as the first logical plural party', () => {
  assert.deepEqual(loadPartiesFromRecord({ consignor: { party: 'sender', name: 'Sender', contactNumber: '123' } }, 'consignor'), [
    { party: 'sender', name: 'Sender', contactNumber: '123' },
  ]);
});

test('plural snapshots take precedence and retain order; blank additional rows are omitted', () => {
  const load = { consignor: { name: 'Old' }, consignors: [{ party: 'a', name: ' A ', contactNumber: '' }, { party: '', name: ' ', contactNumber: '' }, { party: 'b', name: 'B', contactNumber: '2' }] };
  assert.deepEqual(cleanLoadParties(loadPartiesFromRecord(load, 'consignor')), [
    { party: 'a', name: 'A', contactNumber: '' }, { party: 'b', name: 'B', contactNumber: '2' },
  ]);
});

test('duplicate detection only uses reliable saved Party identities', () => {
  assert.deepEqual(duplicateLoadPartyIndexes([{ party: 'abc' }, { party: 'ABC' }, { party: null, name: 'Manual' }, { party: null, name: 'Manual' }]), [0, 1]);
});

test('View, PDF/Print and WhatsApp compatibility use all plural and legacy parties', async () => {
  const { getLoadDocumentSections } = await import('./loadDocument.mjs');
  const { buildLoadWhatsAppShare } = await import('./loadWhatsApp.mjs');
  const load = { lrNumber: 'LR-MULTI', consignors: [{ name: 'Sender A', contactNumber: '' }, { name: 'Sender B', contactNumber: '222' }], consignees: [{ name: 'Receiver A' }, { name: 'Receiver B' }] };
  const sections = getLoadDocumentSections(load);
  const consignorRows = sections.find((section) => section.title === 'Consignor').rows;
  const consigneeRows = sections.find((section) => section.title === 'Consignee').rows;
  assert.ok(consignorRows.some(([label, value]) => label === 'Consignor 2' && value === 'Sender B'));
  assert.ok(!consignorRows.some(([label]) => label === 'Consignor 1 Contact'));
  assert.ok(consigneeRows.some(([, value]) => value === 'Receiver B'));
  const share = buildLoadWhatsAppShare(load).message;
  assert.match(share, /Consignors:\n1\. Sender A\n2\. Sender B\n   Contact: 222/);
  assert.match(share, /Consignees:\n1\. Receiver A\n2\. Receiver B/);
  const legacy = buildLoadWhatsAppShare({ consignor: { name: 'Old Sender' }, consignee: { name: 'Old Receiver' } }).message;
  assert.match(legacy, /Consignor: Old Sender/);
  assert.match(legacy, /Consignee: Old Receiver/);
});
