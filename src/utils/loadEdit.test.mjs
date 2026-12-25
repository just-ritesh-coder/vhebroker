import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLoadEditPayload, correctedIndiaTimestamp, loadToForm, validateLoadEdit } from './loadEdit.mjs';

const record = {
  _id: 'load-id', status: 'completed', from: 'Bhiwandi', to: 'Lucknow', lrNumber: 'LR-42', memoNumber: 'VHE/26-27/145',
  loadDate: '2026-11-30',
  packageQuantity: 10, weight: 2.5, weightUnit: 'MT',
  loadingPoint: 'Old Loading', unloadingPoint: 'Old Unloading',
  ewayBillNumber: '000123456789', ewayBillExpiresAt: '2026-12-24T18:29:00.000Z',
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
  assert.deepEqual(form.consignors, [{ party: 'party-a', name: 'Party A', contactNumber: '9876543210' }]);
  assert.deepEqual(form.consignees, [{ party: '', name: 'Manual Receiver', contactNumber: '9123456789' }]);
  assert.equal(form.broker, 'broker-a');
  assert.deepEqual(form.loadingPoints, ['Old Loading']);
  assert.deepEqual(form.unloadingPoints, ['Old Unloading']);
  assert.deepEqual(form.ewayBills, [{ number: '000123456789', expiryDate: '2026-12-24' }]);
});

test('plural Load parties hydrate in order and edit mirrors the first to legacy fields', () => {
  const plural = { ...record, consignors: [{ party: 'sender-a', name: 'Sender A', contactNumber: '111' }, { party: null, name: 'Manual Sender B', contactNumber: '' }], consignees: [{ party: 'receiver-a', name: 'Receiver A', contactNumber: '' }, { party: 'receiver-b', name: 'Receiver B', contactNumber: '222' }] };
  const form = loadToForm(plural);
  assert.equal(form.consignors.length, 2);
  assert.equal(form.consignees.length, 2);
  const payload = buildLoadEditPayload(form);
  assert.equal(payload.consignors[1].name, 'Manual Sender B');
  assert.equal(payload.consignees[1].party, 'receiver-b');
  assert.deepEqual(payload.consignor, payload.consignors[0]);
  assert.deepEqual(payload.consignee, payload.consignees[0]);
});

test('blank extra parties are omitted and duplicate saved identities are rejected', () => {
  const form = loadToForm(record);
  form.consignors.push({ party: '', name: '   ', contactNumber: '' });
  const payload = buildLoadEditPayload(form);
  assert.equal(payload.consignors.length, 1);
  form.consignors.push({ party: 'party-a', name: 'Another label', contactNumber: '' });
  assert.match(validateLoadEdit(form, 'loaded').consignors, /only once/);
  assert.equal(validateLoadEdit({ ...form, consignors: [{ party: null, name: '', contactNumber: '' }, { party: null, name: '', contactNumber: '' }] }, 'loaded').consignors, undefined);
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
  assert.equal(form.consignors[0].party, historical.consignor.party);
  assert.equal(form.consignors[0].name, 'Old Sender');
  assert.equal(form.consignees[0].party, historical.consignee.party);
  assert.equal(form.consignees[0].name, 'Old Receiver');
  assert.equal(form.consignors[0].contactNumber, '111');
  assert.equal(form.consignees[0].contactNumber, '222');
  assert.equal(form.broker, historical.broker);
  assert.deepEqual(form.lrBroker, { name: 'Old Broker', contactNumber: '9876543210' });
  const payload = buildLoadEditPayload(form);
  assert.equal(payload.consignors[0].party, historical.consignor.party);
  assert.equal(payload.consignor.name, 'Old Sender');
  assert.equal(payload.consignees[0].party, historical.consignee.party);
  assert.equal(payload.consignors[0].contactNumber, '111');
  assert.equal(payload.consignees[0].contactNumber, '222');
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

test('ISO business dates from the API hydrate as HTML date values and validate unchanged edits', () => {
  const form = loadToForm({ ...record, loadDate: '2026-11-30T00:00:00.000Z' });
  assert.equal(form.loadDate, '2026-11-30');
  assert.deepEqual(validateLoadEdit(form, 'completed'), {});
  assert.equal(buildLoadEditPayload(form).loadDate, '2026-11-30');
});

test('Load Date, Actual Loading Date, and Delivery Date edits stay bound to separate properties', () => {
  const original = loadToForm(record);

  const businessDateForm = { ...original, loadDate: '2026-12-01' };
  const businessDatePayload = buildLoadEditPayload(businessDateForm);
  assert.equal(businessDatePayload.loadDate, '2026-12-01');
  assert.equal('loadedAt' in businessDatePayload, false);
  assert.equal('unloadedAt' in businessDatePayload, false);

  const loadingDateForm = { ...original, loadedAt: '2026-12-02' };
  const loadingDatePayload = buildLoadEditPayload(loadingDateForm);
  assert.equal(loadingDatePayload.loadDate, original.loadDate);
  assert.equal(loadingDatePayload.loadedAt, '2026-12-02T04:30:00.000Z');
  assert.equal('unloadedAt' in loadingDatePayload, false);

  const deliveryDateForm = { ...original, unloadedAt: '2026-12-03' };
  const deliveryDatePayload = buildLoadEditPayload(deliveryDateForm);
  assert.equal(deliveryDatePayload.loadDate, original.loadDate);
  assert.equal('loadedAt' in deliveryDatePayload, false);
  assert.equal(deliveryDatePayload.unloadedAt, '2026-12-03T10:00:00.000Z');
});

test('unrelated edits omit unchanged operational dates and preserve their exact timestamps', () => {
  const form = loadToForm(record);
  const payload = buildLoadEditPayload(form);
  assert.deepEqual(Object.keys(payload).sort(), ['broker', 'consignee', 'consignees', 'consignor', 'consignors', 'driverMobile', 'from', 'loadDate', 'loadingPoints', 'lrNumber', 'memoNumber', 'packageQuantity', 'to', 'unloadingPoints', 'vehicleNumber', 'weight', 'weightUnit'].sort());
  assert.equal('ewayBills' in payload, false);
  assert.deepEqual(payload.loadingPoints, ['Old Loading']);
  assert.deepEqual(payload.unloadingPoints, ['Old Unloading']);
  for (const field of ['_id', 'createdBy', 'createdAt', 'history', 'status', 'brokerSnapshot', 'updatedBy']) assert.equal(field in payload, false);
  assert.equal(payload.memoNumber, 'VHE/26-27/145');
});

test('plural Load points hydrate and preserve user order in Edit Load payloads', () => {
  const form = loadToForm({ ...record, loadingPoints: ['Malad', 'Bhiwandi'], unloadingPoints: ['Medak', 'Hyderabad'] });
  assert.deepEqual(form.loadingPoints, ['Malad', 'Bhiwandi']);
  assert.deepEqual(form.unloadingPoints, ['Medak', 'Hyderabad']);
  assert.deepEqual(buildLoadEditPayload(form).loadingPoints, ['Malad', 'Bhiwandi']);
  assert.deepEqual(buildLoadEditPayload(form).unloadingPoints, ['Medak', 'Hyderabad']);
});

test('legacy singular points remain editable and adding another point emits canonical arrays', () => {
  const form = loadToForm({ ...record, loadingPoint: ' MALAD ', unloadingPoint: ' MEDAK ' });
  form.loadingPoints.push('BHIWANDI');
  form.unloadingPoints.push('HYDERABAD');
  const payload = buildLoadEditPayload(form);
  assert.deepEqual(payload.loadingPoints, ['MALAD', 'BHIWANDI']);
  assert.deepEqual(payload.unloadingPoints, ['MEDAK', 'HYDERABAD']);
  assert.equal('loadedAt' in payload, false);
  assert.equal('unloadedAt' in payload, false);
  assert.equal('status' in payload, false);
});

test('legacy singular E-Way Bill hydrates without changing an unrelated Edit Load payload', () => {
  const legacy = loadToForm({ ...record, ewayBillNumber: '000123456789', ewayBillExpiresAt: '2026-12-24T18:29:59.999Z' });
  assert.deepEqual(legacy.ewayBills, [{ number: '000123456789', expiryDate: '2026-12-24' }]);
  assert.equal('ewayBills' in buildLoadEditPayload(legacy), false);
});

test('editing E-Way bills sends ordered string numbers and existing India end-of-day expiries', () => {
  const form = loadToForm(record);
  form.ewayBills = [
    { number: '001234567890', expiryDate: '2026-12-24' },
    { number: '987654321098', expiryDate: '2026-12-26' },
  ];
  assert.deepEqual(buildLoadEditPayload(form).ewayBills, [
    { number: '001234567890', expiryDate: '2026-12-24T23:59:00+05:30' },
    { number: '987654321098', expiryDate: '2026-12-26T23:59:00+05:30' },
  ]);
  form.ewayBills[1].number = form.ewayBills[0].number;
  assert.match(validateLoadEdit(form, 'pending_loading').ewayBills, /unique/);
});

test('historical Loads without memoNumber map and edit as blank text', () => {
  const historical = { ...record };
  delete historical.memoNumber;
  const form = loadToForm(historical);
  assert.equal(form.memoNumber, '');
  assert.equal(buildLoadEditPayload(form).memoNumber, '');
});

test('editing a Party or Broker snapshot drops only the explicitly replaced historical reference', () => {
  const form = { ...loadToForm(record), consignors: [{ party: null, name: 'New Manual Sender', contactNumber: '' }], lrBroker: { name: 'New Manual Broker', contactNumber: '123' }, brokerSnapshotChanged: true };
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
