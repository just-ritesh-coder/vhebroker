import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLoadEditPayload, correctedIndiaTimestamp, loadToForm, validateLoadEdit } from './loadEdit.mjs';

const record = {
  _id: 'load-id', status: 'completed', from: 'Bhiwandi', to: 'Lucknow', lrNumber: 'LR-42', memoNumber: 'VHE/26-27/145',
  packageQuantity: 10, weight: 2.5, weightUnit: 'MT',
  consignor: { party: 'party-a', name: 'Party A', contactNumber: '9876543210' }, consignee: { party: null, name: 'Manual Receiver', contactNumber: '9123456789' },
  broker: 'broker-a', brokerSnapshot: { broker: 'broker-a', companyName: 'Broker A' },
  loadedAt: '2026-12-01T04:30:00.000Z', unloadedAt: '2026-12-01T10:00:00.000Z',
};

test('maps existing Load and linked/manual references into edit form', () => {
  const form = loadToForm(record);
  assert.equal(form.from, 'Bhiwandi');
  assert.equal(form.to, 'Lucknow');
  assert.equal(form.lrNumber, 'LR-42');
  assert.equal(form.memoNumber, 'VHE/26-27/145');
  assert.equal(form.packageQuantity, 10);
  assert.equal(form.weight, 2.5);
  assert.equal(form.weightUnit, 'MT');
  assert.deepEqual(form.consignor, { party: 'party-a', name: 'Party A', contactNumber: '9876543210' });
  assert.deepEqual(form.consignee, { party: '', name: 'Manual Receiver', contactNumber: '9123456789' });
  assert.equal(form.broker, 'broker-a');
});

test('dangling Party and Broker references retain their Load snapshot labels in edit form', () => {
  const historical = {
    ...record,
    broker: '507f1f77bcf86cd799439099',
    brokerSnapshot: { broker: '507f1f77bcf86cd799439099', name: 'Old Broker', companyName: 'Old Broker Company', mobile: '9876543210' },
    consignor: { party: '507f1f77bcf86cd799439098', name: 'Old Sender', contactNumber: '111' },
    consignee: { party: '507f1f77bcf86cd799439097', name: 'Old Receiver', contactNumber: '222' },
  };
  const form = loadToForm(historical);
  assert.equal(form.consignor.party, historical.consignor.party);
  assert.equal(form.consignor.name, 'Old Sender');
  assert.equal(form.consignee.party, historical.consignee.party);
  assert.equal(form.consignee.name, 'Old Receiver');
  assert.equal(form.consignor.contactNumber, '111');
  assert.equal(form.consignee.contactNumber, '222');
  assert.equal(form.broker, historical.broker);
  assert.deepEqual(form.lrBroker, { name: 'Old Broker', contactNumber: '9876543210' });
  const payload = buildLoadEditPayload(form);
  assert.equal(payload.consignor.party, historical.consignor.party);
  assert.equal(payload.consignor.name, 'Old Sender');
  assert.equal(payload.consignee.party, historical.consignee.party);
  assert.equal(payload.consignor.contactNumber, '111');
  assert.equal(payload.consignee.contactNumber, '222');
  assert.equal(payload.broker, historical.broker);
});

test('historical records without operational timestamps map blank and omit them from the update payload', () => {
  const legacy = { ...record };
  delete legacy.loadedAt;
  delete legacy.unloadedAt;
  const form = loadToForm(legacy);
  assert.equal(form.loadedAt, '');
  assert.equal(form.unloadedAt, '');
  assert.equal('loadedAt' in buildLoadEditPayload(form), false);
  assert.equal('unloadedAt' in buildLoadEditPayload(form), false);
});

test('current operational timestamps map into the Admin correction form', () => {
  const form = loadToForm(record);
  assert.equal(form.loadedAt, '2026-12-01');
  assert.equal(form.unloadedAt, '2026-12-01');
});

test('unrelated edits omit unchanged operational dates and preserve their exact timestamps', () => {
  const form = loadToForm(record);
  const payload = buildLoadEditPayload(form);
  assert.deepEqual(Object.keys(payload).sort(), ['broker', 'consignee', 'consignor', 'driverMobile', 'ewayBillExpiresAt', 'ewayBillNumber', 'from', 'loadingPoint', 'lrNumber', 'memoNumber', 'packageQuantity', 'to', 'unloadingPoint', 'vehicleNumber', 'weight', 'weightUnit'].sort());
  for (const field of ['_id', 'createdBy', 'createdAt', 'history', 'status', 'brokerSnapshot', 'updatedBy']) assert.equal(field in payload, false);
  assert.equal(payload.memoNumber, 'VHE/26-27/145');
});

test('historical Loads without memoNumber map and edit as blank text', () => {
  const historical = { ...record };
  delete historical.memoNumber;
  const form = loadToForm(historical);
  assert.equal(form.memoNumber, '');
  assert.equal(buildLoadEditPayload(form).memoNumber, '');
});

test('editing a Party or Broker snapshot drops only the explicitly replaced historical reference', () => {
  const form = { ...loadToForm(record), consignor: { party: null, name: 'New Manual Sender', contactNumber: '' }, lrBroker: { name: 'New Manual Broker', contactNumber: '123' }, brokerSnapshotChanged: true };
  const payload = buildLoadEditPayload(form);
  assert.deepEqual(payload.consignor, { party: null, name: 'New Manual Sender', contactNumber: '' });
  assert.deepEqual(payload.lrBroker, { name: 'New Manual Broker', contactNumber: '123' });
  assert.equal('broker' in payload, false);
});

test('custom historical Broker snapshot stays local and round-trips without a master ID', () => {
  const custom = { ...record, broker: null, brokerSnapshot: { broker: null, name: 'Shree Balaji Transport', companyName: 'Balaji Logistics', mobile: '98765-43210' } };
  const form = loadToForm(custom);
  assert.equal(form.broker, '');
  assert.deepEqual(form.lrBroker, { name: 'Shree Balaji Transport', contactNumber: '98765-43210' });
  const payload = buildLoadEditPayload(form);
  assert.equal('broker' in payload, false);
  assert.deepEqual(payload.customBroker, { name: 'Shree Balaji Transport', companyName: 'Balaji Logistics', mobile: '98765-43210' });
});

test('editing keeps Broker optional and permits snapshot-only local details', () => {
  const customForm = loadToForm({ ...record, broker: null, brokerSnapshot: { name: '', broker: null } });
  assert.equal(validateLoadEdit(customForm, 'completed').customBrokerName, undefined);
  customForm.lrBroker = { name: 'Custom Transport', contactNumber: '' };
  customForm.brokerSnapshotChanged = true;
  assert.deepEqual(buildLoadEditPayload(customForm).lrBroker, { name: 'Custom Transport', contactNumber: '' });
});

test('date correction preserves India clock time and treats an unchanged calendar day as unchanged', () => {
  const automatic = '2026-12-19T12:05:00.000Z'; // 5:35 PM IST
  assert.equal(correctedIndiaTimestamp('2026-12-19', automatic, 'loadedAt').toISOString(), automatic);
  assert.equal(correctedIndiaTimestamp('2026-12-18', automatic, 'loadedAt').toISOString(), '2026-12-18T12:05:00.000Z');
  assert.equal(correctedIndiaTimestamp('2026-12-18', '2026-12-19T12:05:00.000Z', 'unloadedAt').toISOString(), '2026-12-18T12:05:00.000Z');
});

test('correction timestamps without prior values use start-of-day for loading and end-of-day for delivery', () => {
  assert.equal(correctedIndiaTimestamp('2026-12-18', null, 'loadedAt').toISOString(), '2026-12-17T18:30:00.000Z');
  assert.equal(correctedIndiaTimestamp('2026-12-18', null, 'unloadedAt').toISOString(), '2026-12-18T18:29:59.999Z');
});

test('unrelated Edit Load save does not create false correction entries or fail same-day ordering', () => {
  const sameDay = { ...record, loadedAt: '2026-12-01T12:00:00.000Z', unloadedAt: '2026-12-01T15:00:00.000Z' };
  const form = loadToForm(sameDay);
  assert.deepEqual(validateLoadEdit(form, 'completed'), {});
  const payload = buildLoadEditPayload(form);
  assert.equal('loadedAt' in payload, false);
  assert.equal('unloadedAt' in payload, false);
  form.loadedAt = '2026-12-02';
  assert.equal(validateLoadEdit(form, 'completed').unloadedAt, 'Delivery date must be on or after Loading Date');
});
