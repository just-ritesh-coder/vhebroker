const test = require('node:test');
const assert = require('node:assert/strict');
const { Broker, Party, Vehicle, Load, ProposalEmailLog } = require('../models');
const { permanentlyDeleteBroker } = require('../controllers/brokerController');
const { permanentlyDeleteParty, getPartyEmailLogs } = require('../controllers/partyController');
const { getLoad, listLoads, updateLoad } = require('../controllers/loadController');

const ids = {
  broker: '507f1f77bcf86cd799439011',
  consignor: '507f1f77bcf86cd799439012',
  consignee: '507f1f77bcf86cd799439013',
  load: '507f1f77bcf86cd799439014',
};

function response() {
  let status = 200;
  let body;
  return { status(code) { status = code; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } };
}

function query(value) {
  return {
    sort() { return this; }, skip() { return this; }, limit() { return this; },
    async lean() { return structuredClone(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

function next(error) { if (error) throw error; }

test('force-deleting Broker and both Parties preserves combined historical Load and ProposalEmailLogs', async (t) => {
  const broker = { _id: ids.broker, companyName: 'North Star Carriers' };
  const consignor = { _id: ids.consignor, companyName: 'Historical Sender' };
  const consignee = { _id: ids.consignee, companyName: 'Historical Receiver' };
  const load = {
    _id: ids.load, lrNumber: 'LR-HISTORY-8C', from: 'Jaipur', to: 'Delhi', status: 'completed',
    broker: ids.broker,
    brokerSnapshot: { broker: ids.broker, name: 'North Star', companyName: 'North Star Carriers', mobile: '9876543210' },
    consignor: { party: ids.consignor, name: 'Historical Sender' },
    consignee: { party: ids.consignee, name: 'Historical Receiver' },
    vehicleNumber: 'RJ14AB1234', driverMobile: '9876543211', loadedAt: new Date('2026-06-01T04:30:00.000Z'),
    unloadedAt: new Date('2026-06-02T04:30:00.000Z'),
    remarks: [{ text: 'Delivered safely', createdAt: new Date('2026-06-02T05:00:00.000Z') }],
    history: [{ event: 'created', at: new Date('2026-06-01T04:00:00.000Z') }],
  };
  const originalLoad = structuredClone(load);
  const vehicles = [{ _id: 'owned-vehicle', broker: ids.broker }, { _id: 'other-vehicle', broker: 'other-broker' }];
  const logs = [
    { _id: 'log-with-snapshot', party: ids.consignor, partyNameSnapshot: 'Historical Sender', recipientEmail: 'sender@example.test', status: 'sent', timestamp: new Date('2026-06-01T05:00:00.000Z') },
    { _id: 'legacy-log', party: ids.consignor, recipientEmail: 'legacy@example.test', status: 'failed', timestamp: new Date('2025-01-01T00:00:00.000Z') },
  ];
  const brokers = new Map([[ids.broker, broker]]);
  const parties = new Map([[ids.consignor, consignor], [ids.consignee, consignee]]);

  t.mock.method(Broker, 'findById', async (id) => brokers.get(String(id)) || null);
  t.mock.method(Broker, 'findOneAndDelete', async ({ _id }) => brokers.get(String(_id)) && brokers.delete(String(_id)) ? broker : null);
  t.mock.method(Party, 'findById', async (id) => parties.get(String(id)) || null);
  t.mock.method(Party, 'findOneAndDelete', async ({ _id }) => { const found = parties.get(String(_id)); parties.delete(String(_id)); return found || null; });
  t.mock.method(Vehicle, 'deleteMany', async ({ broker: brokerId }) => {
    const before = vehicles.length;
    for (let index = vehicles.length - 1; index >= 0; index -= 1) if (String(vehicles[index].broker) === String(brokerId)) vehicles.splice(index, 1);
    return { deletedCount: before - vehicles.length };
  });
  t.mock.method(Load, 'findById', (id) => String(id) === ids.load ? query(load) : query(null));
  t.mock.method(Load, 'findByIdAndUpdate', async (_id, changes) => Object.assign(load, changes));
  t.mock.method(Load, 'find', (filter) => {
    const regexes = filter.$or || [];
    const matches = regexes.some((item) => {
      const [[path, expression]] = Object.entries(item);
      const value = path === 'brokerSnapshot.name' ? load.brokerSnapshot.name
        : path === 'brokerSnapshot.companyName' ? load.brokerSnapshot.companyName
          : path === 'consignor.name' ? load.consignor.name
            : path === 'consignee.name' ? load.consignee.name : '';
      return expression instanceof RegExp && expression.test(value);
    });
    return query(matches && (!filter.status || load.status === filter.status) ? [load] : []);
  });
  t.mock.method(Load, 'countDocuments', async (filter) => {
    if (filter.status && filter.status !== load.status) return 0;
    if (!filter.$or) return 1;
    return filter.$or.some((item) => Object.entries(item).some(([path, expression]) => {
      const value = path === 'brokerSnapshot.name' ? load.brokerSnapshot.name
        : path === 'brokerSnapshot.companyName' ? load.brokerSnapshot.companyName
          : path === 'consignor.name' ? load.consignor.name
            : path === 'consignee.name' ? load.consignee.name : '';
      return expression instanceof RegExp && expression.test(value);
    })) ? 1 : 0;
  });
  t.mock.method(ProposalEmailLog, 'find', (filter) => query(logs.filter((log) => String(log.party) === String(filter.party))));

  const brokerResponse = response();
  await permanentlyDeleteBroker({ params: { id: ids.broker }, query: { force: 'true' } }, brokerResponse, next);
  assert.equal(brokerResponse.result().status, 200);
  assert.equal(brokers.has(ids.broker), false);
  assert.deepEqual(vehicles.map(({ _id }) => _id), ['other-vehicle']);

  for (const partyId of [ids.consignor, ids.consignee]) {
    const partyResponse = response();
    await permanentlyDeleteParty({ params: { id: partyId }, query: { force: 'true' } }, partyResponse, next);
    assert.equal(partyResponse.result().status, 200);
  }
  assert.equal(parties.size, 0);
  assert.deepEqual(load, originalLoad, 'master deletion must not rewrite Load refs, snapshots, remarks, history, or timestamps');
  assert.equal(logs.length, 2);
  assert.equal(logs[0].party, ids.consignor);
  assert.equal(logs[0].partyNameSnapshot, 'Historical Sender');
  assert.equal(logs[0].recipientEmail, 'sender@example.test');
  assert.equal(logs[1].party, ids.consignor);
  assert.equal(Object.hasOwn(logs[1], 'partyNameSnapshot'), false, 'legacy logs without a snapshot stay unchanged');

  const detailsResponse = response();
  await getLoad({ params: { id: ids.load } }, detailsResponse, next);
  assert.equal(detailsResponse.result().status, 200);
  assert.deepEqual(detailsResponse.result().body.data.brokerSnapshot, originalLoad.brokerSnapshot);
  assert.equal(detailsResponse.result().body.data.consignor.name, 'Historical Sender');
  assert.equal(detailsResponse.result().body.data.consignee.name, 'Historical Receiver');

  const registerResponse = response();
  await listLoads({ query: { q: 'North Star Carriers', status: 'completed' } }, registerResponse, next);
  assert.equal(registerResponse.result().body.data.results.length, 1, 'historical Broker snapshot remains searchable in the register');
  assert.equal(registerResponse.result().body.data.results[0].brokerSnapshot.companyName, 'North Star Carriers');

  const logResponse = response();
  await getPartyEmailLogs({ params: { id: ids.consignor }, query: {} }, logResponse, next);
  assert.equal(logResponse.result().status, 200);
  assert.equal(logResponse.result().body.data.logs.length, 2, 'email log retrieval does not require the deleted Party master');
  assert.equal(logResponse.result().body.data.logs[0].partyNameSnapshot, 'Historical Sender');
  assert.equal(Object.hasOwn(logResponse.result().body.data.logs[1], 'partyNameSnapshot'), false);

  const { getLoadDocumentSections } = await import('../../src/utils/loadDocument.mjs');
  const { buildLoadWhatsAppShare } = await import('../../src/utils/loadWhatsApp.mjs');
  const { loadToForm, buildLoadEditPayload } = await import('../../src/utils/loadEdit.mjs');
  const brokerSection = getLoadDocumentSections(detailsResponse.result().body.data).find((section) => section.title === 'Broker');
  assert.deepEqual(brokerSection.rows, [['Broker Name', 'North Star'], ['Company Name', 'North Star Carriers'], ['Contact', '9876543210']]);
  const share = buildLoadWhatsAppShare(detailsResponse.result().body.data);
  assert.match(share.message, /Broker: North Star Carriers/);
  assert.match(share.url, /wa\.me/);

  const form = loadToForm(detailsResponse.result().body.data);
  const editPayload = buildLoadEditPayload({ ...form, from: 'Jaipur City' });
  assert.equal(editPayload.broker, ids.broker);
  assert.equal(editPayload.consignor.party, ids.consignor);
  assert.equal(editPayload.consignee.party, ids.consignee);

  const editResponse = response();
  await updateLoad({ params: { id: ids.load }, body: { from: 'Jaipur City' }, identity: { id: 'admin-id', accountType: 'admin' } }, editResponse, next);
  assert.equal(editResponse.result().status, 200);
  assert.equal(load.from, 'Jaipur City');
  assert.deepEqual(load.brokerSnapshot, originalLoad.brokerSnapshot);
  assert.deepEqual(load.consignor, originalLoad.consignor);
  assert.deepEqual(load.consignee, originalLoad.consignee);
  assert.equal(load.vehicleNumber, originalLoad.vehicleNumber);
  assert.equal(load.driverMobile, originalLoad.driverMobile);
  assert.deepEqual(load.loadedAt, originalLoad.loadedAt);
  assert.deepEqual(load.unloadedAt, originalLoad.unloadedAt);
  assert.equal(load.history[0].event, originalLoad.history[0].event);
  assert.deepEqual(load.remarks, originalLoad.remarks);
});
