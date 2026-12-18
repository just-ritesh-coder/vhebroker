const test = require('node:test');
const assert = require('node:assert/strict');
const {
  capacityStatus, cityPattern, locationsCompatible, matchBrokerToRouteEnquiry, normalizeLocation, parseCapacity,
} = require('../utils/routeCapabilityMatching');

const query = (overrides = {}) => ({ from: 'Bhiwandi', to: 'Chennai', vehicleType: '', minCapacity: '', capacityUnit: 'MT', ...overrides });
const broker = (routes, extra = {}) => ({ _id: 'broker-1', routes, ...extra });

test('route comparison trims and ignores case while matching city with optional exact region', () => {
  assert.deepEqual(normalizeLocation('  BHIWANDI ,  Maharashtra '), { city: 'bhiwandi', region: 'maharashtra' });
  assert.equal(locationsCompatible(' Bhiwandi ', 'bhiwandi, Maharashtra'), true);
  assert.equal(locationsCompatible('Bhiwandi, Maharashtra', 'Bhiwandi, Gujarat'), false);
  assert.equal(cityPattern('Bhiwandi').test('Bhiwandi, Maharashtra'), true);
  assert.equal(cityPattern('Bhiwandi, Maharashtra').test('Bhiwandi'), true);
});

test('route matching remains directional and does not fuzzy-match different cities', () => {
  const record = broker([{ from: 'Bhiwandi, Maharashtra', to: 'Chennai, Tamil Nadu' }]);
  assert.ok(matchBrokerToRouteEnquiry(record, query({ from: ' bhiwandi ', to: 'CHENNAI' })));
  assert.equal(matchBrokerToRouteEnquiry(record, query({ from: 'Aurangabad', to: 'Chennai' })), null);
  assert.equal(matchBrokerToRouteEnquiry(record, query({ from: 'Chennai', to: 'Bhiwandi' })), null);
});

test('requested vehicle type filters route-wise capability exactly and supports custom names', () => {
  const record = broker([
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' },
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Trailer', capacity: '25-30', capacityUnit: 'MT' },
    { from: 'Mumbai', to: 'Delhi', vehicleType: 'Full Body', capacity: '25', capacityUnit: 'MT' },
  ]);
  const container = matchBrokerToRouteEnquiry(record, query({ vehicleType: ' container ' }));
  assert.equal(container.matchingCapabilities.length, 1);
  assert.equal(container.matchingCapabilities[0].vehicleType, 'Container');
  assert.equal(matchBrokerToRouteEnquiry(record, query({ vehicleType: 'Refrigerated Truck' })), null);
  const custom = broker([{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Refrigerated Truck', capacity: 'Any' }]);
  assert.equal(matchBrokerToRouteEnquiry(custom, query({ vehicleType: 'refrigerated truck' })).vehicleMatchStatus, 'matched');
  assert.equal(matchBrokerToRouteEnquiry(record, query()).matchingCapabilities.length, 2);
});

test('Container details are exposed as descriptive metadata and do not affect vehicle or capacity matching', () => {
  const record = broker([{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT', containerDetails: '32 FT / 15 MT / SXL' }]);
  const match = matchBrokerToRouteEnquiry(record, query({ vehicleType: 'Container', minCapacity: 18, capacityUnit: 'MT' }));
  assert.ok(match);
  assert.equal(match.matchingCapabilities[0].containerDetails, '32 FT / 15 MT / SXL');
  assert.equal(match.matchingCapabilities[0].capacityStatus, 'compatible');
  assert.ok(matchBrokerToRouteEnquiry(broker([{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' }]), query({ vehicleType: 'Container', minCapacity: 18 })));
});

test('capacity parser recognizes only deterministic formats', () => {
  assert.deepEqual(parseCapacity('15-20'), { kind: 'range', low: 15, high: 20 });
  assert.deepEqual(parseCapacity('Up to 25'), { kind: 'max', high: 25 });
  assert.deepEqual(parseCapacity('10+'), { kind: 'min', low: 10 });
  assert.deepEqual(parseCapacity('15'), { kind: 'exact', high: 15 });
  assert.deepEqual(parseCapacity('Any'), { kind: 'any' });
  assert.equal(parseCapacity('10 to 15 approx'), null);
});

test('route-wise capacity range and flexible forms produce safe compatible/incompatible results', () => {
  const capability = (capacity, capacityUnit = 'MT') => broker([{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity, capacityUnit }]);
  assert.equal(matchBrokerToRouteEnquiry(capability('15-20'), query({ vehicleType: 'Container', minCapacity: '18' })).capacityMatchStatus, 'compatible');
  assert.equal(matchBrokerToRouteEnquiry(capability('15-20'), query({ vehicleType: 'Container', minCapacity: '25' })), null);
  assert.equal(matchBrokerToRouteEnquiry(capability('Up to 25'), query({ vehicleType: 'Container', minCapacity: '20' })).capacityMatchStatus, 'compatible');
  assert.equal(matchBrokerToRouteEnquiry(capability('10+'), query({ vehicleType: 'Container', minCapacity: '15' })).capacityMatchStatus, 'compatible');
  assert.equal(matchBrokerToRouteEnquiry(capability('15'), query({ vehicleType: 'Container', minCapacity: '15' })).capacityMatchStatus, 'compatible');
  assert.equal(matchBrokerToRouteEnquiry(capability('Any'), query({ vehicleType: 'Container', minCapacity: '500' })).capacityMatchStatus, 'compatible');
});

test('KG and MT convert safely; Ton is compared only against the same unit', () => {
  assert.equal(capacityStatus('15000', 'KG', 15, 'MT'), 'compatible');
  assert.equal(capacityStatus('15000', 'KG', 16, 'MT'), 'incompatible');
  assert.equal(capacityStatus('15', 'MT', 15000, 'KG'), 'compatible');
  assert.equal(capacityStatus('15', 'Ton', 15, 'Ton'), 'compatible');
  assert.equal(capacityStatus('15', 'Ton', 15, 'MT'), 'verify');
  assert.equal(capacityStatus('15', '', 15, 'MT'), 'verify');
});

test('unparseable or unsupported capacity is retained as Verify with Broker', () => {
  const record = broker([{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '10 to 15 approx', capacityUnit: 'MT' }]);
  const match = matchBrokerToRouteEnquiry(record, query({ vehicleType: 'Container', minCapacity: 18 }));
  assert.ok(match);
  assert.equal(match.matchQuality, 'verify');
  assert.equal(match.matchingCapabilities[0].capacityStatus, 'verify');
});

test('capabilities on unrelated routes never leak into the matched route', () => {
  const record = broker([
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' },
    { from: 'Mumbai', to: 'Delhi', vehicleType: 'Trailer', capacity: '40', capacityUnit: 'MT' },
  ]);
  assert.equal(matchBrokerToRouteEnquiry(record, query({ vehicleType: 'Trailer' })), null);
  const match = matchBrokerToRouteEnquiry(record, query({ vehicleType: 'Container' }));
  assert.equal(match.matchingCapabilities.length, 1);
  assert.equal(match.matchingCapabilities[0].capacity, '15-20');
});

test('global legacy capability does not leak to an old route on a mixed-format Broker', () => {
  const record = broker([
    { from: 'Bhiwandi', to: 'Chennai' },
    { from: 'Mumbai', to: 'Delhi', vehicleType: 'Trailer', capacity: '40', capacityUnit: 'MT' },
  ], { vehicleCapabilities: [{ vehicleType: 'Container', capacityTons: 30 }] });
  const match = matchBrokerToRouteEnquiry(record, query({ vehicleType: 'Container', minCapacity: 20 }));
  assert.equal(match.matchQuality, 'verify');
  assert.equal(match.matchingCapabilities[0].source, 'unverified');
  assert.equal(match.matchingCapabilities[0].capacity, null);
});

test('same-corridor alternatives return only the requested route capability without duplicate Broker records', () => {
  const record = broker([
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' },
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Trailer', capacity: '25-30', capacityUnit: 'MT' },
  ]);
  const match = matchBrokerToRouteEnquiry(record, query({ vehicleType: 'Container' }));
  assert.equal(match.matchingCapabilities.length, 1);
  assert.equal(match.matchingCapabilities[0].vehicleType, 'Container');
});

test('legacy numeric capabilities and vehicle types remain searchable without mixing into new route capabilities', () => {
  const legacy = broker([{ from: 'Bhiwandi', to: 'Chennai' }], {
    vehicleCapabilities: [{ vehicleType: 'Container', capacityTons: 20 }],
  });
  assert.equal(matchBrokerToRouteEnquiry(legacy, query({ vehicleType: 'Container', minCapacity: 18 })).capacityMatchStatus, 'compatible');
  assert.equal(matchBrokerToRouteEnquiry(legacy, query({ vehicleType: 'Container', minCapacity: 25 })), null);
  const legacyTypes = broker([{ from: 'Bhiwandi', to: 'Chennai' }], { vehicleTypes: ['Container'] });
  assert.equal(matchBrokerToRouteEnquiry(legacyTypes, query({ vehicleType: 'Container' })).matchingCapabilities[0].capacityStatus, 'notRequested');
  const newFormat = broker([{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Trailer', capacity: '25', capacityUnit: 'MT' }], {
    vehicleCapabilities: [{ vehicleType: 'Container', capacityTons: 40 }],
  });
  assert.equal(matchBrokerToRouteEnquiry(newFormat, query({ vehicleType: 'Container' })), null);
});

test('legacy unknown capability remains a route match marked for manual verification', () => {
  const legacy = broker([{ from: 'Bhiwandi', to: 'Chennai' }]);
  const match = matchBrokerToRouteEnquiry(legacy, query({ vehicleType: 'Container', minCapacity: 20 }));
  assert.equal(match.vehicleMatchStatus, 'verify');
  assert.equal(match.capacityMatchStatus, 'verify');
  assert.equal(match.matchQuality, 'verify');
});
