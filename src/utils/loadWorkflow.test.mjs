import test from 'node:test';
import assert from 'node:assert/strict';
import { canMarkLoadDelivered, indiaDateTimeDefaults, loadRegisterStatus, loadStatusLabel, loadStatusPresentation } from './loadWorkflow.mjs';
import { getEwayBillState } from './ewayBill.mjs';

test('delivery date and time defaults use Asia/Kolkata across UTC date boundaries', () => {
  assert.deepEqual(indiaDateTimeDefaults(new Date('2026-12-13T19:00:00.000Z')), { date: '2026-12-14', time: '00:30' });
});

test('only in-transit loads can be marked delivered', () => {
  assert.equal(canMarkLoadDelivered({ status: 'in_transit' }), true);
  assert.equal(canMarkLoadDelivered({ status: 'completed' }), false);
  assert.equal(canMarkLoadDelivered({ status: 'loaded' }), false);
  assert.equal(canMarkLoadDelivered(null), false);
});

test('register views request active or completed records without creating another record state', () => {
  assert.equal(loadRegisterStatus('active'), 'active');
  assert.equal(loadRegisterStatus('delivered'), 'completed');
  assert.equal(loadStatusLabel('completed'), 'Delivered');
});

test('Load statuses share the required accessible label, badge and subtle row presentation', () => {
  assert.deepEqual(loadStatusPresentation('pending_loading'), {
    label: 'Pending Loading', badgeClass: 'border border-slate-300 bg-slate-100 text-slate-700', rowClass: 'bg-slate-50/60',
  });
  assert.deepEqual(loadStatusPresentation('loaded'), {
    label: 'Loaded', badgeClass: 'border border-blue-200 bg-blue-50 text-blue-700', rowClass: 'bg-blue-50/30',
  });
  assert.deepEqual(loadStatusPresentation('in_transit'), {
    label: 'In Transit', badgeClass: 'border border-orange-200 bg-orange-50 text-orange-800', rowClass: 'bg-orange-50/30',
  });
  assert.deepEqual(loadStatusPresentation('completed'), {
    label: 'Delivered', badgeClass: 'border border-emerald-200 bg-emerald-50 text-emerald-700', rowClass: 'bg-emerald-50/30',
  });
  assert.equal(loadStatusLabel('completed'), 'Delivered');
  assert.equal(loadStatusPresentation('unknown').label, 'unknown');
  assert.match(loadStatusPresentation('unknown').badgeClass, /slate/);
});

test('expired E-Way warning stays red independently of Load status styling', () => {
  const eway = getEwayBillState('EWB-1', '2026-12-13T05:00:00.000Z', new Date('2026-12-14T05:00:00.000Z'));
  assert.equal(eway.state, 'expired');
  assert.equal(eway.tone, 'danger');
  assert.match(loadStatusPresentation('in_transit').badgeClass, /orange/);
  assert.doesNotMatch(loadStatusPresentation('in_transit').badgeClass, /red|rose/);
});
