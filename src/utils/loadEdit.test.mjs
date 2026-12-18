import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLoadEditPayload, loadToForm, validateLoadEdit } from './loadEdit.mjs';

const record = {
  _id: 'load-id', status: 'completed', from: 'Bhiwandi', to: 'Lucknow', lrNumber: 'LR-42', memoNumber: 'VHE/26-27/145',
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
  assert.equal(form.memoNumber, 'VHE/26-27/145');
  assert.equal(form.packageQuantity, 10);
  assert.equal(form.weight, 2.5);
  assert.equal(form.weightUnit, 'MT');
  assert.deepEqual(form.consignor, { party: 'party-a', name: 'Party A' });
  assert.deepEqual(form.consignee, { party: '', name: 'Manual Receiver' });
  assert.equal(form.broker, 'broker-a');
});

test('dangling Party and Broker references retain their Load snapshot labels in edit form', () => {
  const historical = {
    ...record,
    broker: '507f1f77bcf86cd799439099',
    brokerSnapshot: { broker: '507f1f77bcf86cd799439099', name: 'Old Broker', companyName: 'Old Broker Company', mobile: '9876543210' },
    consignor: { party: '507f1f77bcf86cd799439098', name: 'Old Sender' },
    consignee: { party: '507f1f77bcf86cd799439097', name: 'Old Receiver' },
  };
  const form = loadToForm(historical);
  assert.equal(form.consignor.party, historical.consignor.party);
  assert.equal(form.consignor.name, 'Old Sender');
  assert.equal(form.consignee.party, historical.consignee.party);
  assert.equal(form.consignee.name, 'Old Receiver');
  assert.equal(form.broker, historical.broker);
  assert.equal(form.brokerName, 'Old Broker Company');
  const payload = buildLoadEditPayload(form);
  assert.equal(payload.consignor.party, historical.consignor.party);
  assert.equal(payload.consignor.name, 'Old Sender');
  assert.equal(payload.consignee.party, historical.consignee.party);
  assert.equal(payload.broker, historical.broker);
});

test('historical operational timestamps are not mapped into the general edit form', () => {
  const form = loadToForm(record);
  for (const field of ['loadDate', 'loadTime', 'unloadDate', 'unloadTime']) assert.equal(field in form, false);
});

test('builds an explicit update payload without protected fields or status', () => {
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

test('payload clears stale Party and Broker IDs when switching to manual values', () => {
  const form = { ...loadToForm(record), consignor: { party: '', name: 'New Manual Sender' }, broker: '' };
  const payload = buildLoadEditPayload(form);
  assert.deepEqual(payload.consignor, { party: null, name: 'New Manual Sender' });
  assert.equal(payload.broker, null);
});

test('custom Broker snapshots map into edit safely and round-trip without a master ID', () => {
  const custom = { ...record, broker: null, brokerSnapshot: { broker: null, name: 'Shree Balaji Transport', companyName: 'Balaji Logistics', mobile: '98765-43210' } };
  const form = loadToForm(custom);
  assert.equal(form.brokerMode, 'custom');
  assert.equal(form.broker, '');
  assert.deepEqual(form.customBroker, { name: 'Shree Balaji Transport', companyName: 'Balaji Logistics', mobile: '98765-43210' });
  const payload = buildLoadEditPayload(form);
  assert.equal('broker' in payload, false);
  assert.deepEqual(payload.customBroker, form.customBroker);
});

test('custom Broker name is required in edit mode but contact remains optional', () => {
  const customForm = { ...loadToForm({ ...record, broker: null, brokerSnapshot: { name: '', broker: null } }), brokerMode: 'custom', customBroker: { name: '', companyName: '', mobile: '' } };
  assert.equal(validateLoadEdit(customForm, 'completed').customBrokerName, 'Broker name is required');
  customForm.customBroker.name = 'Custom Transport';
  assert.equal(validateLoadEdit(customForm, 'completed').customBrokerName, undefined);
});

test('general edit leaves historical load and delivery timestamps unchanged', () => {
  const payload = buildLoadEditPayload(loadToForm(record));
  assert.equal('loadedAt' in payload, false);
  assert.equal('unloadedAt' in payload, false);
  assert.deepEqual(validateLoadEdit(loadToForm(record), 'completed'), {});
});
