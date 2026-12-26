import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createBrokerRoute,
  serializeBrokerRoutes,
  validateBrokerRoutes,
} from './utils/brokerRoutes.mjs';

const source = readFileSync(new URL('./components/BrokerFormV117.jsx', import.meta.url), 'utf8');
const parentSource = readFileSync(new URL('./pages/BrokerManagement.jsx', import.meta.url), 'utf8');

test('BrokerFormV117 exposes the restored corridor layout and wide-form controls', () => {
  assert.match(source, /Service Route Corridors/);
  assert.match(source, /label="Destination State"/);
  assert.match(source, /Destination Cities/);
  assert.match(source, /Remove Destination/);
  assert.match(source, /Add Another From City/);
  assert.match(source, /Capabilities apply only to this destination/);
  assert.match(source, /idPrefix.*useId/);
});

test('Add and Edit Broker modals both render the restored form and wide modal size', () => {
  assert.equal((parentSource.match(/<BrokerFormV117\b/g) || []).length, 2);
  assert.equal((parentSource.match(/title="(?:Add New Broker|Edit Broker)" size="wide"/g) || []).length, 2);
  assert.doesNotMatch(parentSource, /<BrokerForm\s+form=/);
  assert.doesNotMatch(parentSource, /capabilityDraftRef=\{capabilityDraftRef\}/);
});

test('BrokerFormV117 targets capabilities by destination and stable row id', () => {
  assert.match(source, /changeCapability = \(groupId, destinationId, rowId, field, value\)/);
  assert.match(source, /destination\._destinationId !== destinationId/);
  assert.match(source, /capability\._rowId !== rowId/);
  assert.doesNotMatch(source, /destinations:\s*\(current\.destinations \|\| \[\]\)\.map\(\(destination\) =>/);
});

test('different destination capabilities serialize independently', () => {
  const groups = [{ _groupId: 'origin', from: 'Mumbai', destinations: [
    { _destinationId: 'delhi', to: 'Delhi', capabilities: [{ ...createBrokerRoute('delhi-cap'), vehicleType: 'Full Body', capacity: '15', capacityUnit: 'MT' }] },
    { _destinationId: 'jaipur', to: 'Jaipur', capabilities: [{ ...createBrokerRoute('jaipur-cap'), vehicleType: 'Container', capacity: '20', capacityUnit: 'MT' }] },
  ] }];
  assert.deepEqual(serializeBrokerRoutes(groups), [
    { from: 'Mumbai', to: 'Delhi', vehicleType: 'Full Body', capacity: '15', capacityUnit: 'MT' },
    { from: 'Mumbai', to: 'Jaipur', vehicleType: 'Container', capacity: '20', capacityUnit: 'MT', containerDetails: '' },
  ]);
});

test('empty and legacy flat routes remain valid through the existing contract', () => {
  const routes = [
    { from: 'Mumbai', to: 'Delhi' },
    { from: 'Mumbai', to: 'Jaipur', vehicleType: 'Container', capacity: '20', capacityUnit: 'MT' },
  ];
  assert.deepEqual(validateBrokerRoutes(routes), {});
  assert.deepEqual(serializeBrokerRoutes(routes), [
    { from: 'Mumbai', to: 'Delhi' },
    { from: 'Mumbai', to: 'Jaipur', vehicleType: 'Container', capacity: '20', capacityUnit: 'MT', containerDetails: '' },
  ]);
});

test('destination state remains UI-only and is not part of the route payload', () => {
  assert.doesNotMatch(source, /serializeBrokerRoutes/);
  assert.doesNotMatch(source, /setField\([^,]+,\s*['"]state['"]/);
  assert.deepEqual(serializeBrokerRoutes([{ from: 'Mumbai', to: 'Delhi', state: 'Maharashtra' }]), [{ from: 'Mumbai', to: 'Delhi' }]);
});
