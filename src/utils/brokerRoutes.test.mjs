import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addBrokerCapability, addBrokerDestination, addBrokerRouteGroup, brokerRoutesForForm, canonicalCityName,
  createBrokerDestination, createBrokerRoute, createBrokerRouteGroup, flattenBrokerRouteGroups,
  removeBrokerCapability, removeBrokerDestination, removeBrokerRoute, removeBrokerRouteGroup,
  removeQuickBrokerRoute, routeCapabilityLabel, routeHasConfiguredCapabilities, serializeBrokerRoutes,
  suggestDestinationState, updateQuickBrokerRoute, updateRouteCapability, upsertQuickBrokerRoute,
  upsertRouteCapability, validateBrokerRoutes,
} from './brokerRoutes.mjs';

test('route capability rows hold vehicle, flexible capacity, unit and container detail values', () => {
  assert.deepEqual(createBrokerRoute('new-1'), {
    _rowId: 'new-1', vehicleType: '', customVehicleType: '', capacity: '', capacityUnit: '', containerDetails: '',
  });
});

test('one From group supports multiple destinations and multiple independent From groups', () => {
  let groups = [createBrokerRouteGroup('origin-1', 'destination-1', 'cap-1')];
  groups = addBrokerDestination(groups, 'origin-1', { _destinationId: 'destination-2', to: 'Chennai', capabilities: [createBrokerRoute('cap-2')] });
  groups = addBrokerRouteGroup(groups, {
    _groupId: 'origin-2', from: 'Mumbai', destinations: [{ _destinationId: 'destination-3', to: 'Pune', capabilities: [createBrokerRoute('cap-3')] }],
  });
  groups = groups.map((group) => group._groupId === 'origin-1' ? { ...group, from: 'Bhiwandi', destinations: group.destinations.map((destination, index) => index === 0 ? { ...destination, to: 'Delhi' } : destination) } : group);
  assert.deepEqual(serializeBrokerRoutes(groups).map(({ from, to }) => [from, to]), [['Bhiwandi', 'Delhi'], ['Bhiwandi', 'Chennai'], ['Mumbai', 'Pune']]);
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
  assert.match(routeCapabilityLabel(serialized[0]), /^Container .*15-20 MT$/);
});

test('Container Details is unrestricted text, round-trips during edit, and is omitted for other types', () => {
  const text = 'Custom 36 FT / Double Axle HC, Refrigerated';
  const grouped = brokerRoutesForForm([
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', containerDetails: text },
    { from: 'Delhi', to: 'Jaipur', vehicleType: 'Open Body', containerDetails: 'stale' },
  ]);
  const form = flattenBrokerRouteGroups(grouped);
  assert.equal(form[0].containerDetails, text);
  assert.equal(form[1].containerDetails, '');
  const saved = serializeBrokerRoutes(grouped);
  assert.equal(saved[0].containerDetails, text);
  assert.equal('containerDetails' in saved[1], false);
  const invalid = structuredClone(grouped);
  invalid[0].destinations[0].capabilities[0].containerDetails = 'x'.repeat(201);
  assert.equal(validateBrokerRoutes(invalid)['route-saved-route-0-containerDetails'], 'Container details must be 200 characters or fewer');
  const blankDetails = structuredClone(grouped);
  blankDetails[0].destinations[0].capabilities[0].containerDetails = '';
  assert.deepEqual(validateBrokerRoutes(blankDetails), {});
  const validDetails = structuredClone(grouped);
  validDetails[0].destinations[0].capabilities[0].containerDetails = '32 Feet Single Axle';
  assert.deepEqual(validateBrokerRoutes(validDetails), {});
  const label = routeCapabilityLabel({ vehicleType: 'Container', capacity: '15', capacityUnit: 'MT', containerDetails: text });
  assert.match(label, /^Container .*15 MT .*Custom 36 FT/);
  assert.equal(routeCapabilityLabel({ vehicleType: 'Container' }), 'Container');
  assert.equal(routeCapabilityLabel({ vehicleType: 'Open Body', containerDetails: 'stale' }), 'Open Body');
});

test('Broker form exposes Container Details only as conditional free text and clears it on type changes', () => {
  const source = readFileSync(new URL('../pages/BrokerManagement.jsx', import.meta.url), 'utf8');
  assert.match(source, /capDraft\.vehicleType === 'Container' && \(\s*<FormInput[\s\S]*?label="Container Details"[\s\S]*?type="text"/);
  assert.match(source, /field === 'vehicleType' && value !== 'Container'.*containerDetails: ''/);
  assert.match(source, /field === 'vehicleType' && value === 'Container' && prev\.vehicleType !== 'Container'.*containerDetails: ''/);
  assert.match(source, /CityAutocomplete[\s\S]*?-quick-from/);
  assert.match(source, /CityAutocomplete[\s\S]*?-quick-to/);
  assert.match(source, /\{logicalRoutes\.length\} configured/);
  assert.match(source, /Add Route/);
  assert.match(source, /broker-routes-table/);
  assert.match(source, /capDraft\.vehicleType === 'Other' && \(\s*<FormInput[\s\S]*?label="Custom Vehicle Type"/);
  assert.doesNotMatch(source, /label="Container Details"[^\n]*<FormSelect/);
});

test('edit mapping preserves route-wise values and tolerates legacy From/To routes', () => {
  const flatRoutes = [
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Pickup', capacity: '10+', capacityUnit: 'Ton' },
    { from: 'Delhi', to: 'Jaipur' },
    { from: 'Pune', to: 'Surat', vehicleType: 'Custom Trailer', capacity: 'Any' },
  ];
  const formRoutes = brokerRoutesForForm(flatRoutes);
  assert.equal(formRoutes[0].destinations[0].capabilities[0].vehicleType, 'Pickup');
  assert.equal(formRoutes[0].destinations[0].capabilities[0].capacity, '10+');
  assert.equal(formRoutes[1].destinations[0].capabilities[0].vehicleType, '');
  assert.deepEqual(serializeBrokerRoutes(formRoutes), [
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Pickup', capacity: '10+', capacityUnit: 'Ton' },
    { from: 'Delhi', to: 'Jaipur' },
    { from: 'Pune', to: 'Surat', vehicleType: 'Custom Trailer', capacity: 'Any' },
  ]);
});

test('editing flat routes groups by origin and destination while preserving every capability and flat meaning', () => {
  const existing = [
    { from: 'Bhiwandi', to: 'Delhi', vehicleType: 'Container', capacity: '15', capacityUnit: 'MT', containerDetails: '32 FT' },
    { from: 'Bhiwandi', to: 'Delhi', vehicleType: 'Container', capacity: '20', capacityUnit: 'MT', containerDetails: '32 FT' },
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Open Body', capacity: '15', capacityUnit: 'MT' },
    { from: 'Mumbai', to: 'Pune', vehicleType: 'Custom Trailer', capacity: 'Any' },
  ];
  const groups = brokerRoutesForForm(existing);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].from, 'Bhiwandi');
  assert.equal(groups[0].destinations.length, 2);
  assert.equal(groups[0].destinations[0].capabilities.length, 2);
  assert.deepEqual(serializeBrokerRoutes(groups), existing);
});

test('removing a destination preserves sibling destinations and removing a capability preserves its sibling', () => {
  let groups = [{
    _groupId: 'origin', from: 'Bhiwandi', destinations: [
      { _destinationId: 'delhi', to: 'Delhi', capabilities: [createBrokerRoute('delhi-15'), createBrokerRoute('delhi-20')] },
      { _destinationId: 'chennai', to: 'Chennai', capabilities: [createBrokerRoute('chennai-15')] },
    ],
  }];
  groups = removeBrokerCapability(groups, 'origin', 'delhi', 'delhi-15');
  assert.deepEqual(groups[0].destinations[0].capabilities.map(({ _rowId }) => _rowId), ['delhi-20']);
  groups = removeBrokerDestination(groups, 'origin', 'delhi');
  assert.deepEqual(groups[0].destinations.map(({ to }) => to), ['Chennai']);
  groups = removeBrokerRouteGroup(groups, 'origin');
  assert.deepEqual(groups, []);
});

test('removing the final capability leaves the destination as an unverified route', () => {
  const groups = [{ _groupId: 'origin', from: 'Bhiwandi', destinations: [{ _destinationId: 'to', to: 'Delhi', capabilities: [createBrokerRoute('last')] }] }];
  const updated = removeBrokerCapability(groups, 'origin', 'to', 'last');
  assert.deepEqual(serializeBrokerRoutes(updated), [{ from: 'Bhiwandi', to: 'Delhi' }]);
});

test('grouped validation keeps exact duplicate rules and does not collapse different capacities', () => {
  const groups = [{ _groupId: 'origin', from: 'Bhiwandi', destinations: [{ _destinationId: 'delhi', to: 'Delhi', capabilities: [
    { ...createBrokerRoute('one'), vehicleType: 'Container', capacity: '15', capacityUnit: 'MT' },
    { ...createBrokerRoute('two'), vehicleType: 'Container', capacity: '20', capacityUnit: 'MT' },
    { ...createBrokerRoute('three'), vehicleType: 'Container', capacity: '15', capacityUnit: 'MT' },
  ] }] }];
  assert.equal(validateBrokerRoutes(groups)['route-three-from'], 'This exact route capability is already added');
  groups[0].destinations[0].capabilities.pop();
  assert.deepEqual(validateBrokerRoutes(groups), {});
});

test('grouped destinations serialize capabilities only to their own directional route', () => {
  const groups = [{ _groupId: 'bhiwandi', from: 'Bhiwandi', destinations: [
    { _destinationId: 'delhi', to: 'Delhi', capabilities: [{ ...createBrokerRoute('container'), vehicleType: 'Container', capacity: '20', capacityUnit: 'MT' }] },
    { _destinationId: 'chennai', to: 'Chennai', capabilities: [{ ...createBrokerRoute('open'), vehicleType: 'Open Body', capacity: '15', capacityUnit: 'MT' }] },
  ] }];
  assert.deepEqual(serializeBrokerRoutes(groups), [
    { from: 'Bhiwandi', to: 'Delhi', vehicleType: 'Container', capacity: '20', capacityUnit: 'MT', containerDetails: '' },
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Open Body', capacity: '15', capacityUnit: 'MT' },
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

test('suggestDestinationState resolves unambiguous cities, aliases, ambiguous cities, and custom places', () => {
  assert.deepEqual(suggestDestinationState('Mumbai'), { state: 'Maharashtra', status: 'suggested', ambiguous: false, candidates: ['Maharashtra'] });
  assert.deepEqual(suggestDestinationState('bombay'), { state: 'Maharashtra', status: 'suggested', ambiguous: false, candidates: ['Maharashtra'] });
  assert.deepEqual(suggestDestinationState('Custom Hub 99'), { state: '', status: 'custom', ambiguous: false, candidates: [] });
  const ambiguous = suggestDestinationState('Rampur', [
    { city: 'Rampur', state: 'Uttar Pradesh' },
    { city: 'Rampur', state: 'Himachal Pradesh' },
  ]);
  assert.equal(ambiguous.status, 'ambiguous');
  assert.equal(ambiguous.ambiguous, true);
  assert.equal(ambiguous.state, '');
});

test('quick route upsert, edit, and remove preserve sibling routes and capabilities', () => {
  let groups = [];
  let res = upsertQuickBrokerRoute(groups, { from: 'Bhiwandi', to: 'Delhi', groupId: 'g1', destinationId: 'd1', capabilityId: 'c1' });
  assert.equal(res.error, null);
  groups = res.groups;
  res = upsertQuickBrokerRoute(groups, { from: 'Bhiwandi', to: 'Chennai', groupId: 'g2', destinationId: 'd2', capabilityId: 'c2' });
  assert.equal(res.error, null);
  groups = res.groups;
  const dup = upsertQuickBrokerRoute(groups, { from: 'bhiwandi', to: 'delhi', groupId: 'g3', destinationId: 'd3', capabilityId: 'c3' });
  assert.equal(dup.error, 'This route is already configured');

  groups[0].destinations[0].capabilities[0].vehicleType = 'Container';
  assert.equal(routeHasConfiguredCapabilities(groups[0].destinations[0]), true);
  assert.equal(routeHasConfiguredCapabilities(groups[0].destinations[1]), false);

  const edited = updateQuickBrokerRoute(groups, { groupId: 'g1', destinationId: 'd1', from: 'Mumbai', to: 'Delhi', nextGroupId: 'g-mumbai' });
  assert.equal(edited.error, null);
  assert.deepEqual(serializeBrokerRoutes(edited.groups), [
    { from: 'Bhiwandi', to: 'Chennai' },
    { from: 'Mumbai', to: 'Delhi', vehicleType: 'Container', containerDetails: '' },
  ]);

  const afterRemove = removeQuickBrokerRoute(edited.groups, 'g1', 'd2');
  assert.deepEqual(serializeBrokerRoutes(afterRemove), [
    { from: 'Mumbai', to: 'Delhi', vehicleType: 'Container', containerDetails: '' },
  ]);
});

test('canonicalCityName formats known cities canonically while preserving custom locations and aliases', () => {
  assert.equal(canonicalCityName('patna'), 'Patna');
  assert.equal(canonicalCityName('  bhiwandi '), 'Bhiwandi');
  assert.equal(canonicalCityName('Bombay'), 'Bombay');
  assert.equal(canonicalCityName('Custom Industrial Hub'), 'Custom Industrial Hub');
});

test('Phase 3: upsertRouteCapability and updateRouteCapability preserve route-specific capabilities and prevent duplicates', () => {
  let groups = brokerRoutesForForm([
    { from: 'Bhiwandi', to: 'Delhi' },
    { from: 'Thane', to: 'Delhi' },
  ]);
  const bId = groups[0]._groupId;
  const bDestId = groups[0].destinations[0]._destinationId;
  const tId = groups[1]._groupId;
  const tDestId = groups[1].destinations[0]._destinationId;

  const emptyRes = upsertRouteCapability(groups, { groupId: bId, destinationId: bDestId, capability: createBrokerRoute('c1') });
  assert.ok(emptyRes.error);

  let res = upsertRouteCapability(groups, {
    groupId: bId, destinationId: bDestId,
    capability: { ...createBrokerRoute('c1'), vehicleType: 'Container', capacity: '15', capacityUnit: 'MT', containerDetails: '32 FT' },
  });
  assert.equal(res.error, null);
  groups = res.groups;

  const dup = upsertRouteCapability(groups, {
    groupId: bId, destinationId: bDestId,
    capability: { ...createBrokerRoute('c2'), vehicleType: 'Container', capacity: '15', capacityUnit: 'MT', containerDetails: '32 FT' },
  });
  assert.equal(dup.error, 'This exact capability is already added for this route');

  res = upsertRouteCapability(groups, {
    groupId: tId, destinationId: tDestId,
    capability: { ...createBrokerRoute('c3'), vehicleType: 'Trailer', capacity: '30', capacityUnit: 'MT' },
  });
  assert.equal(res.error, null);
  groups = res.groups;

  const updated = updateRouteCapability(groups, {
    groupId: bId, destinationId: bDestId, rowId: 'c1',
    capability: { ...createBrokerRoute('c1'), vehicleType: 'Container', capacity: '20', capacityUnit: 'MT', containerDetails: '32 FT' },
  });
  assert.equal(updated.error, null);
  assert.deepEqual(serializeBrokerRoutes(updated.groups), [
    { from: 'Bhiwandi', to: 'Delhi', vehicleType: 'Container', capacity: '20', capacityUnit: 'MT', containerDetails: '32 FT' },
    { from: 'Thane', to: 'Delhi', vehicleType: 'Trailer', capacity: '30', capacityUnit: 'MT' },
  ]);
});
