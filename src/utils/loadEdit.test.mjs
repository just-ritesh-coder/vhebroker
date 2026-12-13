import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLoadEditPayload, loadToForm, validateLoadEdit } from './loadEdit.mjs';

const record = {
  _id: 'load-id', status: 'completed', from: 'Bhiwandi', to: 'Lucknow', lrNumber: 'LR-42',
  packageQuantity: 10, weight: 2.5, weightUnit: 'MT',
  consignor: { party: 'party-a', name: 'Party A' }, consignee: { party: null, name: 'Manual Receiver' },
  broker: 'broker-a', brokerSnapshot: { broker: 'broker-a', companyName: 'Broker A' },
  loadedAt: '2026-12-01T04:30:00.000Z', unloadedAt: '2026-12-01T10:00:00.000Z',
};

test('maps existing Load and linked/manual references into edit form', () => {
  const form = loadToForm(record);
  assert.equal(form.from, 'Bhiwandi');
  assert.equal(form.to, 'Lucknow');
  assert.equal(form.lrNumber, 'LR-42');
  assert.equal(form.packageQuantity, 10);
  assert.equal(form.weight, 2.5);
  assert.equal(form.weightUnit, 'MT');
  assert.deepEqual(form.consignor, { party: 'party-a', name: 'Party A' });
  assert.deepEqual(form.consignee, { party: '', name: 'Manual Receiver' });
  assert.equal(form.broker, 'broker-a');
});

test('formats existing timestamps as India local date and time', () => {
  const form = loadToForm(record);
  assert.equal(form.loadDate, '2026-12-01');
  assert.equal(form.loadTime, '10:00');
  assert.equal(form.unloadDate, '2026-12-01');
  assert.equal(form.unloadTime, '15:30');
});

test('builds an explicit update payload without protected fields or status', () => {
  const form = loadToForm(record);
  const payload = buildLoadEditPayload(form);
  assert.deepEqual(Object.keys(payload).sort(), ['broker', 'consignee', 'consignor', 'driverMobile', 'ewayBillExpiresAt', 'ewayBillNumber', 'from', 'loadedAt', 'loadingPoint', 'lrNumber', 'packageQuantity', 'to', 'unloadedAt', 'unloadingPoint', 'vehicleNumber', 'weight', 'weightUnit'].sort());
  for (const field of ['_id', 'createdBy', 'createdAt', 'history', 'status', 'brokerSnapshot', 'updatedBy']) assert.equal(field in payload, false);
  assert.equal(payload.loadedAt, '2026-12-01T10:00:00+05:30');
  assert.equal(payload.unloadedAt, '2026-12-01T15:30:00+05:30');
});

test('payload clears stale Party and Broker IDs when switching to manual values', () => {
  const form = { ...loadToForm(record), consignor: { party: '', name: 'New Manual Sender' }, broker: '' };
  const payload = buildLoadEditPayload(form);
  assert.deepEqual(payload.consignor, { party: null, name: 'New Manual Sender' });
  assert.equal(payload.broker, null);
});

test('edit validation rejects unload-before-load and preserves completed chronology', () => {
  const form = { ...loadToForm(record), unloadDate: '2026-11-30', unloadTime: '12:00' };
  assert.equal(validateLoadEdit(form, 'completed').unloadTime, 'Unload time cannot be earlier than load time');
  assert.equal(validateLoadEdit({ ...form, unloadDate: '', unloadTime: '' }, 'completed').unloadTime, 'Unload date and time are required for a completed load');
});
