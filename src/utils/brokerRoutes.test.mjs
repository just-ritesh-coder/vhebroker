import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  brokerRoutesForForm, createBrokerRoute, removeBrokerRoute, routeCapabilityLabel,
  serializeBrokerRoutes, validateBrokerRoutes,
} from './brokerRoutes.mjs';

test('route rows hold From, To, Vehicle Type, flexible Capacity, and Unit', () => {
  assert.deepEqual(createBrokerRoute('new-1'), {
    _rowId: 'new-1', from: '', to: '', vehicleType: '', customVehicleType: '', capacity: '', capacityUnit: '', containerDetails: '',
  });
});

test('multiple routes can share a corridor when capability combinations differ', () => {
  const routes = [
    { _rowId: 'a', from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' },
    { _rowId: 'b', from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Trailer', capacity: '25-30', capacityUnit: 'MT' },
  ];
  assert.deepEqual(validateBrokerRoutes(routes), {});
  assert.equal(serializeBrokerRoutes(routes).length, 2);
  assert.deepEqual(removeBrokerRoute(routes, 'a'), [routes[1]]);
});

test('custom Other type saves the entered value without UI-only route fields', () => {
  const payload = serializeBrokerRoutes([{
    _rowId: 'draft', from: 'Mumbai', to: 'Delhi', vehicleType: 'Other', customVehicleType: 'Refrigerated Truck',
    capacity: '500-1000', capacityUnit: 'KG', legacyOther: false,
  }]);
  assert.deepEqual(payload, [{ from: 'Mumbai', to: 'Delhi', vehicleType: 'Refrigerated Truck', capacity: '500-1000', capacityUnit: 'KG' }]);
  assert.deepEqual(validateBrokerRoutes([{ ...payload[0], _rowId: 'draft', vehicleType: 'Other', customVehicleType: 'Refrigerated Truck' }]), {});
});

test('flexible capacities and all supported units remain text values', () => {
  const routes = ['15-20', 'Up to 25', '500-1000', '10+', 'Any'].map((capacity, index) => ({
    _rowId: `r${index}`, from: `Origin ${index}`, to: `Destination ${index}`,
    vehicleType: index === 0 ? 'Container' : index === 1 ? 'Full Body' : '', capacity,
    capacityUnit: ['MT', 'Ton', 'KG', '', ''][index],
  }));
  const serialized = serializeBrokerRoutes(routes);
  assert.deepEqual(serialized.map((route) => route.capacity), ['15-20', 'Up to 25', '500-1000', '10+', 'Any']);
  assert.deepEqual(serialized.map((route) => route.capacityUnit || ''), ['MT', 'Ton', 'KG', '', '']);
  assert.deepEqual(validateBrokerRoutes(routes), {});
  assert.equal(routeCapabilityLabel(serialized[0]), 'Container • 15-20 MT');
});

test('Container Details is unrestricted text, round-trips during edit, and is omitted for other types', () => {
  const text = 'Custom 36 FT / Double Axle HC, Refrigerated';
  const form = brokerRoutesForForm([
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', containerDetails: text },
    { from: 'Delhi', to: 'Jaipur', vehicleType: 'Open Body', containerDetails: 'stale' },
  ]);
  assert.equal(form[0].containerDetails, text);
  assert.equal(form[1].containerDetails, '');
  const saved = serializeBrokerRoutes(form);
  assert.equal(saved[0].containerDetails, text);
  assert.equal('containerDetails' in saved[1], false);
  assert.equal(validateBrokerRoutes([{ ...form[0], containerDetails: 'x'.repeat(201) }])['route-saved-0-containerDetails'], 'Container details must be 200 characters or fewer');
  assert.deepEqual(validateBrokerRoutes([{ ...form[0], containerDetails: '' }]), {});
  assert.deepEqual(validateBrokerRoutes([{ ...form[0], containerDetails: '32 Feet Single Axle' }]), {});
  assert.equal(routeCapabilityLabel({ vehicleType: 'Container', capacity: '15', capacityUnit: 'MT', containerDetails: text }), `Container • 15 MT • ${text}`);
  assert.equal(routeCapabilityLabel({ vehicleType: 'Container' }), 'Container');
  assert.equal(routeCapabilityLabel({ vehicleType: 'Open Body', containerDetails: 'stale' }), 'Open Body');
});

test('Broker form exposes Container Details only as conditional free text and clears it on type changes', () => {
  const source = readFileSync(new URL('../pages/BrokerManagement.jsx', import.meta.url), 'utf8');
  assert.match(source, /route\.vehicleType === 'Container' && <FormInput[^>]*label="Container Details" type="text"/);
  assert.match(source, /field === 'vehicleType' && value !== 'Container'.*containerDetails: ''/);
  assert.match(source, /field === 'vehicleType' && value === 'Container'.*containerDetails: ''/);
  assert.match(source, /CityAutocomplete id=\{`\$\{capabilityId\}-\$\{rowId\}-from`\}/);
  assert.match(source, /route\.vehicleType === 'Other' && <FormInput[^>]*label="Custom Vehicle Type"/);
  assert.doesNotMatch(source, /label="Container Details"[^\n]*<FormSelect/);
});

test('edit mapping preserves route-wise values and tolerates legacy From/To routes', () => {
  const formRoutes = brokerRoutesForForm([
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Pickup', capacity: '10+', capacityUnit: 'Ton' },
    { from: 'Delhi', to: 'Jaipur' },
    { from: 'Pune', to: 'Surat', vehicleType: 'Custom Trailer', capacity: 'Any' },
  ]);
  assert.equal(formRoutes[0].vehicleType, 'Pickup');
  assert.equal(formRoutes[0].capacity, '10+');
  assert.equal(formRoutes[1].vehicleType, '');
  assert.deepEqual(serializeBrokerRoutes(formRoutes), [
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Pickup', capacity: '10+', capacityUnit: 'Ton' },
    { from: 'Delhi', to: 'Jaipur' },
    { from: 'Pune', to: 'Surat', vehicleType: 'Custom Trailer', capacity: 'Any' },
  ]);
});

test('route validation requires endpoints and rejects only exact duplicate capabilities', () => {
  const errors = validateBrokerRoutes([{ _rowId: 'blank', from: '', to: '' }]);
  assert.equal(errors['route-blank-from'], 'Origin is required');
  assert.equal(errors['route-blank-to'], 'Destination is required');
  const duplicate = { _rowId: 'one', from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' };
  assert.ok(validateBrokerRoutes([duplicate, { ...duplicate, _rowId: 'two' }])['route-two-from']);
  assert.deepEqual(validateBrokerRoutes([duplicate, { ...duplicate, _rowId: 'three', vehicleType: 'Trailer' }]), {});
});

test('a manually typed town or industrial area is valid without choosing a suggestion', () => {
  assert.deepEqual(validateBrokerRoutes([{
    _rowId: 'manual', from: 'Kalyan Industrial Area', to: 'Village Transport Hub',
  }]), {});
});

test('Other selection, capacity length, and unit are validated against backend rules', () => {
  const row = { _rowId: 'x', from: 'Delhi', to: 'Mumbai', vehicleType: 'Other', customVehicleType: '', capacity: '', capacityUnit: '' };
  assert.equal(validateBrokerRoutes([row])['route-x-customVehicleType'], 'Enter the custom vehicle type');
  assert.ok(validateBrokerRoutes([{ ...row, customVehicleType: 'x'.repeat(101), capacity: 'x'.repeat(51), capacityUnit: 'LB' }])['route-x-customVehicleType']);
  assert.ok(validateBrokerRoutes([{ ...row, customVehicleType: 'Pickup', capacity: 'x'.repeat(51), capacityUnit: 'LB' }])['route-x-capacity']);
  assert.ok(validateBrokerRoutes([{ ...row, customVehicleType: 'Pickup', capacityUnit: 'LB' }])['route-x-capacityUnit']);
});
