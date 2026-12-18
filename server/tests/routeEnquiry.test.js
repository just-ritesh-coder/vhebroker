const test = require('node:test');
const assert = require('node:assert/strict');
const { Broker, Vehicle } = require('../models');
const { findRouteBrokers } = require('../controllers/routeEnquiryController');

async function enquire(query) {
  let status;
  let body;
  const res = {
    status(code) { status = code; return this; },
    json(value) { body = value; },
  };
  await findRouteBrokers({ query }, res, (error) => { throw error; });
  return { status, body };
}

test('matches one active broker per supported directional pair independently of fleet', async (t) => {
  const from = 'Bhiwandi';
  const to = 'Chennai';
  const forward = { from, to };
  const records = [
    {
      _id: 'forward', name: 'Broker Name', companyName: 'Broker Company',
      contactPerson: 'Dispatch Contact', mobile: '9123456789',
      status: 'active', isArchived: false, routes: [forward, forward],
    },
    { _id: 'reverse', status: 'active', isArchived: false, routes: [{ from: to, to: from }] },
    { _id: 'split', status: 'active', isArchived: false, routes: [{ from, to: 'Surat' }, { from: 'Pune', to }] },
    { _id: 'inactive', status: 'inactive', isArchived: false, routes: [forward] },
    { _id: 'archived', status: 'active', isArchived: true, routes: [forward] },
    { _id: 'missing', status: 'active', isArchived: false },
  ];
  t.mock.method(Vehicle, 'find', () => assert.fail('Enquiry must not query vehicle records'));
  t.mock.method(Broker, 'find', (query) => ({
    select() { return this; },
    sort() { return this; },
    async lean() {
      const pair = query.routes.$elemMatch;
      return records.filter((broker) => broker.status === query.status &&
        broker.isArchived === query.isArchived &&
        broker.routes?.some((route) => pair.from.test(route.from) && pair.to.test(route.to)));
    },
  }));

  const response = await enquire({
    from: ' bhiwandi ', to: 'CHENNAI', quantity: '2', minCapacity: '15',
    vehicleType: 'Container', materialType: 'Textile',
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.data.totalMatched, 1);
  assert.deepEqual(response.body.data.results.map((broker) => broker.id), ['forward']);
  assert.deepEqual(response.body.data.results[0].matchedRoute, forward);
  assert.equal(response.body.data.results[0].brokerName, 'Broker Name');
  assert.equal(response.body.data.results[0].companyName, 'Broker Company');
  assert.equal(response.body.data.results[0].mobile, '9123456789');

  const reverse = await enquire({ from: to, to: from });
  assert.deepEqual(reverse.body.data.results.map((broker) => broker.id), ['reverse']);
});

test('requires both cities before querying brokers', async (t) => {
  t.mock.method(Broker, 'find', () => assert.fail('Invalid input must not query brokers'));
  assert.equal((await enquire({ from: '  ', to: 'Chennai' })).status, 400);
  assert.equal((await enquire({ from: 'Bhiwandi' })).status, 400);
});

test('returns one result when a broker has multiple matching capabilities', async (t) => {
  const broker = {
    _id: 'multi-capability', companyName: 'Multi Capability Broker', name: 'Dispatch',
    status: 'active', isArchived: false,
    routes: [{ from: 'Bhiwandi', to: 'Lucknow' }],
    vehicleCapabilities: [
      { vehicleType: 'Full Body', capacityTons: 15 },
      { vehicleType: 'Container', capacityTons: 20 },
    ],
  };
  t.mock.method(Broker, 'find', () => ({
    select() { return this; },
    sort() { return this; },
    async lean() { return [broker]; },
  }));

  const response = await enquire({ from: 'Bhiwandi', to: 'Lucknow' });
  assert.equal(response.body.data.totalMatched, 1);
  assert.equal(response.body.data.results.length, 1);
  assert.equal(response.body.data.results[0].id, 'multi-capability');
  assert.equal(response.body.data.results[0].matchingCapabilities.length, 2);
});

test('keeps distinct broker documents as distinct results', async (t) => {
  const route = { from: 'Bhiwandi', to: 'Lucknow' };
  const records = ['broker-a', 'broker-b'].map((_id) => ({
    _id, companyName: _id, status: 'active', isArchived: false, routes: [route],
  }));
  t.mock.method(Broker, 'find', () => ({
    select() { return this; },
    sort() { return this; },
    async lean() { return records; },
  }));

  const response = await enquire({ from: 'Bhiwandi', to: 'Lucknow' });
  assert.equal(response.body.data.totalMatched, 2);
  assert.deepEqual(response.body.data.results.map((item) => item.id), ['broker-a', 'broker-b']);
});

test('deduplicates a broker with multiple matching routes and capabilities', async (t) => {
  const broker = {
    _id: 'route-and-capability-matches', companyName: 'Combined Match Broker',
    status: 'active', isArchived: false,
    routes: [
      { from: 'Bhiwandi', to: 'Lucknow' },
      { from: 'Bhiwandi', to: 'Lucknow' },
    ],
    vehicleCapabilities: [
      { vehicleType: 'Full Body', capacityTons: 15 },
      { vehicleType: 'Trailer', capacityTons: 32 },
    ],
  };
  t.mock.method(Broker, 'find', () => ({
    select() { return this; },
    sort() { return this; },
    async lean() { return [broker]; },
  }));

  const response = await enquire({ from: 'Bhiwandi', to: 'Lucknow', minCapacity: 10 });
  assert.equal(response.body.data.totalMatched, 1);
  assert.equal(response.body.data.results[0].matchingCapabilities.length, 2);
});

test('route-wise capability filters reject a mismatched vehicle while preserving From/To matching', async (t) => {
  const broker = {
    _id: 'route-capability-only', companyName: 'Route Capability Broker',
    status: 'active', isArchived: false,
    routes: [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' }],
  };
  t.mock.method(Broker, 'find', () => ({
    select() { return this; }, sort() { return this; }, async lean() { return [broker]; },
  }));
  const response = await enquire({ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Trailer', minCapacity: '50' });
  assert.equal(response.status, 200);
  assert.equal(response.body.data.totalMatched, 0);
});

test('route-wise capacity returns the matched route capability and a strong match status', async (t) => {
  const broker = {
    _id: 'capacity-match', companyName: 'Capacity Match', name: 'Dispatch', mobile: '9123456789',
    status: 'active', isArchived: false,
    routes: [{ from: 'Bhiwandi, Maharashtra', to: 'Chennai, Tamil Nadu', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' }],
    vehicleCapabilities: [{ vehicleType: 'Trailer', capacityTons: 40 }],
  };
  t.mock.method(Broker, 'find', () => ({ select() { return this; }, sort() { return this; }, async lean() { return [broker]; } }));
  const response = await enquire({ from: ' BHIWANDI ', to: 'chennai', vehicleType: 'container', minCapacity: '18', capacityUnit: 'MT' });
  assert.equal(response.body.data.totalMatched, 1);
  assert.equal(response.body.data.results[0].matchQuality, 'strong');
  assert.deepEqual(response.body.data.results[0].matchedRoute, { from: 'Bhiwandi, Maharashtra', to: 'Chennai, Tamil Nadu' });
  assert.deepEqual(response.body.data.results[0].matchingCapabilities.map(({ vehicleType, capacity, capacityUnit, capacityStatus, source }) => ({ vehicleType, capacity, capacityUnit, capacityStatus, source })), [
    { vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT', capacityStatus: 'compatible', source: 'route' },
  ]);
});

test('Route Enquiry returns Container Details for display without requiring it in the search', async (t) => {
  const broker = {
    _id: 'container-details', companyName: 'Container Broker', status: 'active', isArchived: false,
    routes: [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT', containerDetails: '32 Feet Single Axle' }],
  };
  t.mock.method(Broker, 'find', () => ({ select() { return this; }, sort() { return this; }, async lean() { return [broker]; } }));
  const response = await enquire({ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', minCapacity: '18', capacityUnit: 'MT' });
  assert.equal(response.body.data.results[0].matchingCapabilities[0].containerDetails, '32 Feet Single Axle');
  assert.equal(response.body.data.results[0].matchingCapabilities[0].capacityStatus, 'compatible');
});

test('city plus state matches the same city, but different explicit states do not match', async (t) => {
  const records = [
    { _id: 'same-state', status: 'active', isArchived: false, routes: [{ from: 'Bhiwandi', to: 'Chennai, Tamil Nadu' }] },
    { _id: 'wrong-state', status: 'active', isArchived: false, routes: [{ from: 'Bhiwandi, Gujarat', to: 'Chennai, Tamil Nadu' }] },
  ];
  t.mock.method(Broker, 'find', (query) => ({
    select() { return this; }, sort() { return this; },
    async lean() { return records.filter((broker) => broker.routes.some((route) => query.routes.$elemMatch.from.test(route.from) && query.routes.$elemMatch.to.test(route.to))); },
  }));
  const response = await enquire({ from: 'Bhiwandi, Maharashtra', to: 'Chennai, Tamil Nadu' });
  assert.deepEqual(response.body.data.results.map(({ id }) => id), ['same-state']);
});

test('ambiguous free-text capacity remains visible with Verify status', async (t) => {
  const broker = {
    _id: 'verify-capacity', status: 'active', isArchived: false,
    routes: [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '10 to 15 approx', capacityUnit: 'MT' }],
  };
  t.mock.method(Broker, 'find', () => ({ select() { return this; }, sort() { return this; }, async lean() { return [broker]; } }));
  const response = await enquire({ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', minCapacity: '18', capacityUnit: 'MT' });
  assert.equal(response.body.data.totalMatched, 1);
  assert.equal(response.body.data.results[0].capacityMatchStatus, 'verify');
  assert.equal(response.body.data.results[0].matchQuality, 'verify');
});

test('duplicate query documents with the same Broker ID still produce one result', async (t) => {
  const broker = { _id: 'same-id', companyName: 'Same Broker', status: 'active', isArchived: false, routes: [{ from: 'Bhiwandi', to: 'Chennai' }] };
  t.mock.method(Broker, 'find', () => ({ select() { return this; }, sort() { return this; }, async lean() { return [broker, { ...broker }]; } }));
  const response = await enquire({ from: 'Bhiwandi', to: 'Chennai' });
  assert.equal(response.body.data.totalMatched, 1);
});
