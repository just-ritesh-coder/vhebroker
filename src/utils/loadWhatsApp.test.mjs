import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLoadWhatsAppShare } from './loadWhatsApp.mjs';

test('complete Load WhatsApp share targets broker and includes operational details', () => {
  const share = buildLoadWhatsAppShare({
    lrNumber: 'LR 646', from: 'Bhiwandi', to: 'Bangalore', packageQuantity: 20, weight: 6250, weightUnit: 'KG',
    vehicleNumber: 'KA-10-A-6789', status: 'in_transit', ewayBillNumber: 'EWB-123', ewayBillExpiresAt: '2026-12-14T18:29:00Z',
    brokerSnapshot: { companyName: 'Road Broker', mobile: '9876543210' },
  });
  const url = new URL(share.url);
  assert.equal(url.host, 'wa.me');
  assert.equal(url.pathname, '/919876543210');
  assert.match(decodeURIComponent(url.searchParams.get('text')), /Status: In Transit/);
  assert.match(share.message, /E-Way Bills:\n1\. EWB-123 - Exp: 14\/12\/2026/);
});

test('Load WhatsApp share includes a present memo next to LR and omits blank or historical memo values', () => {
  const withMemo = buildLoadWhatsAppShare({ lrNumber: 'LR 646', memoNumber: 'VHE/26-27/145', from: 'Bhiwandi', to: 'Bangalore' });
  assert.match(withMemo.message, /LR: LR 646\nMemo No\.: VHE\/26-27\/145\nRoute:/);
  for (const memoNumber of ['', null, undefined]) {
    const share = buildLoadWhatsAppShare({ lrNumber: '646', memoNumber, from: 'A', to: 'B' });
    assert.doesNotMatch(share.message, /Memo No\.:|undefined|null/);
  }
});

test('partial and completed shares omit absent fields and include delivery date without time', () => {
  const partial = buildLoadWhatsAppShare({ lrNumber: '646', from: 'A', to: 'B', status: 'pending_loading' });
  assert.equal(partial.message, 'LR: 646\nRoute: A → B\nStatus: Pending Loading');
  assert.equal(new URL(partial.url).pathname, '/');
  assert.doesNotMatch(partial.message, /undefined|null|E-Way Bill|Vehicle:/);
  const completed = buildLoadWhatsAppShare({ lrNumber: '647', from: 'A', to: 'B', status: 'completed', unloadedAt: '2026-12-13T04:00:00Z' });
  assert.match(completed.message, /Status: Completed/);
  assert.match(completed.message, /Delivery Date: 13 Dec 2026/);
  assert.doesNotMatch(completed.message, /Unloaded At|\d{1,2}:\d{2}/);
});

test('invalid broker contact falls back to an encoded manual WhatsApp recipient flow', () => {
  const share = buildLoadWhatsAppShare({ lrNumber: '648', from: 'A & B', to: 'C/D', status: 'loaded', brokerSnapshot: { mobile: '12' } });
  assert.equal(share.recipient, 'Choose a WhatsApp contact');
  assert.equal(new URL(share.url).host, 'wa.me');
  assert.match(decodeURIComponent(new URL(share.url).searchParams.get('text')), /A & B → C\/D/);
});

test('Custom Broker snapshot supplies WhatsApp recipient and message without a Broker ID', () => {
  const share = buildLoadWhatsAppShare({
    lrNumber: '650', from: 'Bhiwandi', to: 'Chennai', broker: null,
    brokerSnapshot: { broker: null, name: 'Shree Balaji Transport', companyName: '', mobile: '9876543210' },
  });
  assert.equal(new URL(share.url).pathname, '/919876543210');
  assert.match(share.message, /Broker: Shree Balaji Transport/);
  assert.doesNotMatch(share.message, /undefined|null/);
});

test('dangling Broker and Party references share historical snapshot names and contacts', () => {
  const share = buildLoadWhatsAppShare({
    lrNumber: 'LR-DANGLING', from: 'Origin', to: 'Destination', status: 'completed',
    broker: '507f1f77bcf86cd799439099', brokerSnapshot: { broker: '507f1f77bcf86cd799439099', name: 'Snapshot Broker', companyName: 'Snapshot Logistics', mobile: '9876543210' },
    consignor: { party: '507f1f77bcf86cd799439098', name: 'Snapshot Sender', contactNumber: '9111111111' },
    consignee: { party: '507f1f77bcf86cd799439097', name: 'Snapshot Receiver', contactNumber: '9222222222' },
  });
  assert.equal(new URL(share.url).pathname, '/919876543210');
  assert.match(share.message, /Broker: Snapshot Logistics/);
  assert.match(share.message, /Broker Contact: 9876543210/);
  assert.match(share.message, /Consignor: Snapshot Sender/);
  assert.match(share.message, /Consignor Contact: 9111111111/);
  assert.match(share.message, /Consignee: Snapshot Receiver/);
  assert.match(share.message, /Consignee Contact: 9222222222/);
  assert.doesNotMatch(share.message, /undefined|null/);
});

test('Load WhatsApp includes all plural loading and unloading points in user order', () => {
  const share = buildLoadWhatsAppShare({
    lrNumber: 'LR-POINTS', from: 'Origin', to: 'Destination', status: 'in_transit',
    loadingPoints: ['Malad', 'Bhiwandi', 'Vashi'], unloadingPoints: ['Medak', 'Hyderabad'],
  });
  assert.match(share.message, /Loading: Malad → Bhiwandi → Vashi/);
  assert.match(share.message, /Unloading: Medak → Hyderabad/);
  assert.ok(share.message.indexOf('Loading:') < share.message.indexOf('Unloading:'));
});

test('Load WhatsApp keeps legacy single-point values and omits empty point lines', () => {
  const historical = buildLoadWhatsAppShare({ lrNumber: 'LR-OLD', loadingPoint: 'Old Warehouse', unloadingPoint: 'Old Gate' });
  assert.match(historical.message, /Loading: Old Warehouse/);
  assert.match(historical.message, /Unloading: Old Gate/);
  const empty = buildLoadWhatsAppShare({ lrNumber: 'LR-EMPTY', loadingPoints: [''], unloadingPoints: [] });
  assert.doesNotMatch(empty.message, /Loading:|Unloading:|\[\]|undefined|null/);
});

test('Load WhatsApp includes every E-Way Bill in input order with its own expiry', () => {
  const share = buildLoadWhatsAppShare({
    lrNumber: 'LR-EWAY', from: 'Origin', to: 'Destination',
    ewayBills: [
      { number: '001234567890', expiryDate: '2026-12-24T18:29:59.999Z' },
      { number: '987654321098', expiryDate: '2026-12-26T18:29:59.999Z' },
    ],
  });
  assert.match(share.message, /E-Way Bills:\n1\. 001234567890 - Exp: 24\/12\/2026\n2\. 987654321098 - Exp: 26\/12\/2026/);
});
