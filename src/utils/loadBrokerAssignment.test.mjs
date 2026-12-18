import test from 'node:test';
import assert from 'node:assert/strict';
import { brokerAssignmentPayload, brokerModeFromLoad } from './loadBrokerAssignment.mjs';

test('classifies existing reference, snapshot-only historical Load, and no Broker safely', () => {
  assert.equal(brokerModeFromLoad({ broker: 'broker-1' }), 'existing');
  assert.equal(brokerModeFromLoad({ brokerSnapshot: { broker: 'broker-2', name: 'Saved' } }), 'existing');
  assert.equal(brokerModeFromLoad({ brokerSnapshot: { name: 'Historical Snapshot', mobile: '9876543210' } }), 'custom');
  assert.equal(brokerModeFromLoad({ brokerSnapshot: { broker: null, name: '', companyName: '', mobile: '' } }), 'none');
  assert.equal(brokerModeFromLoad({}), 'none');
});

test('existing mode submits only a real selected reference and never client snapshot data', () => {
  assert.deepEqual(brokerAssignmentPayload('existing', { brokerId: '507f1f77bcf86cd799439011', customBroker: { name: 'spoofed' } }), {
    payload: { broker: '507f1f77bcf86cd799439011' },
  });
  assert.equal(brokerAssignmentPayload('existing').error, 'Select an existing Broker.');
});

test('custom and none modes submit mutually exclusive safe payloads', () => {
  assert.deepEqual(brokerAssignmentPayload('custom', { brokerId: 'fake-id', customBroker: { name: ' Shree Balaji ', mobile: ' 98765-43210 ' } }), {
    payload: { customBroker: { name: 'Shree Balaji', companyName: '', mobile: '98765-43210' } },
  });
  assert.equal(brokerAssignmentPayload('custom', { customBroker: { name: ' ' } }).error, 'Broker name is required.');
  assert.deepEqual(brokerAssignmentPayload('none', { brokerId: 'broker-a', customBroker: { name: 'ignored' } }), { payload: { broker: null } });
});
