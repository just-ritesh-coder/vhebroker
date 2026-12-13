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
  assert.match(share.message, /E-Way Bill: EWB-123/);
  assert.match(share.message, /Valid Till:/);
});

test('partial and completed shares omit absent fields and show unload time only when present', () => {
  const partial = buildLoadWhatsAppShare({ lrNumber: '646', from: 'A', to: 'B', status: 'pending_loading' });
  assert.equal(partial.message, 'LR: 646\nRoute: A → B\nStatus: Pending Loading');
  assert.equal(new URL(partial.url).pathname, '/');
  assert.doesNotMatch(partial.message, /undefined|null|E-Way Bill|Vehicle:/);
  const completed = buildLoadWhatsAppShare({ lrNumber: '647', from: 'A', to: 'B', status: 'completed', unloadedAt: '2026-12-13T04:00:00Z' });
  assert.match(completed.message, /Status: Completed/);
  assert.match(completed.message, /Unloaded At:/);
});

test('invalid broker contact falls back to an encoded manual WhatsApp recipient flow', () => {
  const share = buildLoadWhatsAppShare({ lrNumber: '648', from: 'A & B', to: 'C/D', status: 'loaded', brokerSnapshot: { mobile: '12' } });
  assert.equal(share.recipient, 'Choose a WhatsApp contact');
  assert.equal(new URL(share.url).host, 'wa.me');
  assert.match(decodeURIComponent(new URL(share.url).searchParams.get('text')), /A & B → C\/D/);
});
