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
