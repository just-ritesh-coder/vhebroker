const test = require('node:test');
const assert = require('node:assert/strict');
const Broker = require('../models/Broker');
const Vehicle = require('../models/Vehicle');
const { validateBrokerInput } = require('../validators/brokerValidator');
const { formatBrokerResponse } = require('../utils/brokerSummary');
const { createBroker, updateBroker } = require('../controllers/brokerController');

function response() {
  let statusCode = 200; let body;
  return { status(code) { statusCode = code; return this; }, json(value) { body = value; return this; }, result() { return { status: statusCode, body }; } };
}

test('accepts distinct decimal capabilities alongside legacy vehicle types', () => {
  const capabilities = [
    { vehicleType: 'Full Body', capacityTons: 15 },
    { vehicleType: 'Container', capacityTons: 20.5 },
    { vehicleType: 'Container', capacityTons: 18 },
    { vehicleType: 'Half Body', capacityTons: 0.05 },
  ];
  const payload = { companyName: 'Test Broker', mobile: '9123456789', vehicleTypes: ['Custom'], vehicleCapabilities: capabilities };
  const result = validateBrokerInput(payload);
  assert.equal(result.isValid, true);
  const document = new Broker(result.sanitized);
  assert.equal(document.validateSync(), undefined);
  const response = formatBrokerResponse(document);
  assert.deepEqual(response.vehicleCapabilities, capabilities);
  assert.deepEqual(response.vehicleTypes, ['Custom']);
});

test('rejects invalid and duplicate capability entries', () => {
  const valid = { vehicleType: 'Trailer', capacityTons: 32 };
  for (const capabilities of [
    null, {}, [null], [{ ...valid, vehicleType: 'Unknown' }],
    [valid, { ...valid, vehicleType: ' Trailer ' }],
    ...[undefined, 0, -1, Infinity, NaN, '32', true].map(capacityTons => [{ ...valid, capacityTons }]),
  ]) {
    const result = validateBrokerInput({ vehicleCapabilities: capabilities }, true);
    assert.equal(result.isValid, false);
    assert.ok(result.errors.vehicleCapabilities);
  }
});

test('returns an empty list for legacy records and distinguishes omitted updates from clearing', () => {
  assert.deepEqual(formatBrokerResponse({ vehicleTypes: ['Open Body'] }).vehicleCapabilities, []);
  assert.deepEqual(validateBrokerInput({ notes: 'Updated' }, true).sanitized, { notes: 'Updated' });
  assert.deepEqual(validateBrokerInput({ vehicleCapabilities: [] }, true).sanitized, { vehicleCapabilities: [] });
});

test('stores route-specific capabilities with flexible capacity strings and canonical units', () => {
  const routes = [
    { from: ' BHIWANDI ', to: 'Chennai', vehicleType: ' Container ', capacity: ' 15-20 ', capacityUnit: 'mt' },
    { from: 'Bhiwandi', to: 'Delhi', vehicleType: 'Full Body', capacity: 'Up to 25', capacityUnit: 'Ton' },
    { from: 'Mumbai', to: 'Pune', vehicleType: 'Other - Refrigerated', capacity: '500-1000', capacityUnit: 'kg' },
  ];
  const result = validateBrokerInput({ companyName: 'Route Capabilities Co', mobile: '9123456789', routes });
  assert.equal(result.isValid, true);
  assert.deepEqual(result.sanitized.routes, [
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' },
    { from: 'Bhiwandi', to: 'Delhi', vehicleType: 'Full Body', capacity: 'Up to 25', capacityUnit: 'Ton' },
    { from: 'Mumbai', to: 'Pune', vehicleType: 'Other - Refrigerated', capacity: '500-1000', capacityUnit: 'KG' },
  ]);
  const broker = new Broker(result.sanitized);
  assert.equal(broker.validateSync(), undefined);
  assert.deepEqual(formatBrokerResponse(broker).routes, result.sanitized.routes);
});

test('same corridor retains multiple distinct route capabilities instead of deduplicating them', () => {
  const result = validateBrokerInput({ routes: [
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' },
    { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Trailer', capacity: '25-30', capacityUnit: 'MT' },
  ] }, true);
  assert.equal(result.isValid, true);
  assert.equal(result.sanitized.routes.length, 2);
  assert.deepEqual(result.sanitized.routes.map((route) => route.vehicleType), ['Container', 'Trailer']);
});

test('route-wise capabilities remain optional for existing records and old route payloads', () => {
  const legacy = { name: 'Legacy Broker', companyName: 'Legacy Co', mobile: '9123456789', routes: [{ from: 'Delhi', to: 'Jaipur' }], vehicleTypes: ['Open Body'], vehicleCapabilities: [{ vehicleType: 'Open Body', capacityTons: 15 }] };
  assert.equal(new Broker(legacy).validateSync(), undefined);
  const result = validateBrokerInput({ routes: [{ from: 'Delhi', to: 'Jaipur' }] }, true);
  assert.equal(result.isValid, true);
  assert.deepEqual(result.sanitized.routes, [{ from: 'Delhi', to: 'Jaipur' }]);
});

test('rejects missing route endpoints and malformed route objects', () => {
  for (const routes of [
    [{ to: 'Chennai' }], [{ from: 'Bhiwandi' }], [null], [[]], ['route'], [{ from: 12, to: 'Chennai' }],
  ]) {
    const result = validateBrokerInput({ routes }, true);
    assert.equal(result.isValid, false);
    assert.ok(result.errors.routes);
  }
});

test('supplied route capability fields are validated and bounded', () => {
  const base = { from: 'Bhiwandi', to: 'Chennai' };
  const invalidRoutes = [
    { ...base, vehicleType: '' },
    { ...base, vehicleType: 'Trailer', capacity: '15-20', capacityUnit: 'Litre' },
    { ...base, vehicleType: 'x'.repeat(101), capacity: '15', capacityUnit: 'MT' },
    { ...base, vehicleType: 'Trailer', capacity: 'x'.repeat(51), capacityUnit: 'MT' },
    { ...base, vehicleType: 4, capacity: '15', capacityUnit: 'MT' },
  ];
  for (const route of invalidRoutes) {
    const result = validateBrokerInput({ routes: [route] }, true);
    assert.equal(result.isValid, false);
    assert.ok(result.errors.routes);
  }
});

test('route capability fields remain optional, and numeric capacity input is stored as text', () => {
  const partial = validateBrokerInput({ routes: [{ from: 'Delhi', to: 'Jaipur', vehicleType: 'Trailer' }] }, true);
  assert.equal(partial.isValid, true);
  assert.deepEqual(partial.sanitized.routes, [{ from: 'Delhi', to: 'Jaipur', vehicleType: 'Trailer' }]);
  const numeric = validateBrokerInput({ routes: [{ from: 'Delhi', to: 'Jaipur', capacity: 15, capacityUnit: 'KG' }] }, true);
  assert.equal(numeric.isValid, true);
  assert.deepEqual(numeric.sanitized.routes, [{ from: 'Delhi', to: 'Jaipur', capacity: '15', capacityUnit: 'KG' }]);
  assert.equal(validateBrokerInput({ routes: [{ from: 'Delhi', to: 'Jaipur', capacity: -2 }] }, true).isValid, false);
});

test('Container route details accept arbitrary trimmed text, punctuation, or blank values without an enum', () => {
  const base = { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15', capacityUnit: 'MT' };
  for (const details of ['32 Feet Single Axle', 'Custom 36 FT Double Axle HC', '32 FT / 15 MT / SXL', '']) {
    const result = validateBrokerInput({ routes: [{ ...base, containerDetails: ` ${details} ` }] }, true);
    assert.equal(result.isValid, true);
    assert.equal(result.sanitized.routes[0].containerDetails, details);
    assert.equal(new Broker({ name: 'Container Broker', companyName: 'Container Broker', mobile: '9123456789', ...result.sanitized }).validateSync(), undefined);
  }
  const routePath = Broker.schema.path('routes').schema.path('containerDetails');
  assert.equal(routePath.instance, 'String');
  assert.equal(routePath.options.trim, true);
  assert.equal(routePath.options.enum, undefined);
});

test('Container details remain optional, historical routes remain valid, and non-Container metadata is ignored', () => {
  const historical = new Broker({ name: 'Legacy Broker', companyName: 'Legacy Broker', mobile: '9123456789', routes: [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container' }] });
  assert.equal(historical.validateSync(), undefined);
  const blank = validateBrokerInput({ routes: [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container' }] }, true);
  assert.equal(blank.isValid, true);
  const stale = validateBrokerInput({ routes: [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Open Body', containerDetails: 'ignored' }] }, true);
  assert.equal(stale.isValid, true);
  assert.equal(stale.sanitized.routes[0].containerDetails, undefined);
});

test('Container Details API validation rejects malformed or excessively long text', () => {
  const base = { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container' };
  assert.equal(validateBrokerInput({ routes: [{ ...base, containerDetails: { axle: 'single' } }] }, true).isValid, false);
  assert.equal(validateBrokerInput({ routes: [{ ...base, containerDetails: 'x'.repeat(201) }] }, true).isValid, false);
});

test('Broker create API accepts and returns route-wise capabilities', async (t) => {
  t.mock.method(Broker, 'findOne', async () => null);
  t.mock.method(Broker, 'create', async (data) => new Broker(data));
  const res = response();
  await createBroker({ body: {
    companyName: 'New Route Broker', mobile: '9123456789',
    routes: [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' }],
  } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 201);
  assert.deepEqual(res.result().body.data.routes, [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' }]);
});

test('legacy Broker edits preserve route capabilities omitted by an older From/To-only client', async (t) => {
  const id = new Broker()._id;
  const existingRoute = { from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT' };
  const broker = { _id: id, mobile: '9123456789', isArchived: false, routes: [existingRoute], async save() { return this; } };
  t.mock.method(Broker, 'findById', async () => broker);
  t.mock.method(Vehicle, 'find', async () => []);
  const res = response();
  await updateBroker({ params: { id: String(id) }, body: { routes: [{ from: 'Bhiwandi', to: 'Chennai' }] } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.deepEqual(broker.routes, [existingRoute]);
  assert.deepEqual(res.result().body.data.routes, [existingRoute]);
});

test('Broker update accepts explicit route capability changes', async (t) => {
  const id = new Broker()._id;
  const broker = { _id: id, mobile: '9123456789', isArchived: false, routes: [{ from: 'Bhiwandi', to: 'Chennai' }], async save() { return this; } };
  t.mock.method(Broker, 'findById', async () => broker);
  t.mock.method(Vehicle, 'find', async () => []);
  const res = response();
  await updateBroker({ params: { id: String(id) }, body: { routes: [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Trailer', capacity: '25-30', capacityUnit: 'MT' }] } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.deepEqual(res.result().body.data.routes, [{ from: 'Bhiwandi', to: 'Chennai', vehicleType: 'Trailer', capacity: '25-30', capacityUnit: 'MT' }]);
});
