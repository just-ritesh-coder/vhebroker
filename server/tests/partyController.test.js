const test = require('node:test');
const assert = require('node:assert/strict');
const { Party, ProposalEmailLog } = require('../models');
const { getParties, createParty, updatePartyStatus, updateProposalAutomation, getPartyEmailLogs, getPartyStats } = require('../controllers/partyController');

function response() {
  let statusCode = 200;
  let body;
  return {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; return this; },
    result() { return { status: statusCode, body }; },
  };
}

test('lists parties with search, status and pagination', async (t) => {
  let receivedQuery;
  t.mock.method(Party, 'find', (query) => {
    receivedQuery = query;
    return {
      sort() { return this; },
      skip() { return this; },
      limit() { return this; },
      async lean() { return [{ _id: 'party-1', companyName: 'Acme', status: 'active' }]; },
    };
  });
  t.mock.method(Party, 'countDocuments', async () => 13);

  const res = response();
  await getParties({ query: { q: 'acme', status: 'active', page: '2', limit: '10' } }, res, (error) => { throw error; });
  const result = res.result();
  assert.equal(result.status, 200);
  assert.equal(result.body.data.page, 2);
  assert.equal(result.body.data.pages, 2);
  assert.equal(result.body.data.total, 13);
  assert.equal(receivedQuery.status, 'active');
  assert.equal(receivedQuery.$or.length, 4);
});

test('rejects an invalid party status update', async () => {
  const res = response();
  await updatePartyStatus({ params: { id: '507f1f77bcf86cd799439011' }, body: { status: 'paused' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 400);
});

test('validates required company and email before create', async (t) => {
  t.mock.method(Party, 'create', () => assert.fail('Invalid party must not be created'));
  const res = response();
  await createParty({ body: { companyName: '', email: 'not-an-email' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 400);
  assert.deepEqual(res.result().body.error.details, {
    companyName: 'Company name is required',
    email: 'Please enter a valid email address',
  });
});

test('configures, pauses and resumes proposal automation without sending email', async (t) => {
  const party = {
    email: 'contact@example.com',
    proposalAutomation: { enabled: false, frequency: 'weekly', sendTime: '10:00', maxEmails: 1, emailsSent: 0, pausedAt: null },
    async save() { return this; },
  };
  t.mock.method(Party, 'findById', async () => party);

  let res = response();
  await updateProposalAutomation({ params: { id: '507f1f77bcf86cd799439011' }, body: { action: 'configure', config: { frequency: 'every2Days', sendTime: '09:30', maxEmails: 3 } } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(party.proposalAutomation.frequency, 'every2Days');
  assert.equal(party.proposalAutomation.sendTime, '09:30');
  assert.equal(party.proposalAutomation.maxEmails, 3);

  res = response();
  await updateProposalAutomation({ params: { id: '507f1f77bcf86cd799439011' }, body: { action: 'enable', config: {} } }, res, (error) => { throw error; });
  assert.equal(party.proposalAutomation.enabled, true);
  res = response();
  await updateProposalAutomation({ params: { id: '507f1f77bcf86cd799439011' }, body: { action: 'pause', config: {} } }, res, (error) => { throw error; });
  assert.equal(party.proposalAutomation.enabled, false);
  assert.ok(party.proposalAutomation.pausedAt instanceof Date);
  res = response();
  await updateProposalAutomation({ params: { id: '507f1f77bcf86cd799439011' }, body: { action: 'resume', config: {} } }, res, (error) => { throw error; });
  assert.equal(party.proposalAutomation.enabled, true);
  assert.equal(party.proposalAutomation.pausedAt, null);
});

test('does not enable automation without a valid party email', async (t) => {
  const party = { email: 'invalid', proposalAutomation: { enabled: false }, async save() { return this; } };
  t.mock.method(Party, 'findById', async () => party);
  const res = response();
  await updateProposalAutomation({ params: { id: '507f1f77bcf86cd799439011' }, body: { action: 'enable', config: {} } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 400);
  assert.equal(party.proposalAutomation.enabled, false);
});

test('returns party activity logs and dashboard email statistics', async (t) => {
  t.mock.method(ProposalEmailLog, 'find', () => ({ sort() { return this; }, limit() { return this; }, async lean() { return [{ status: 'sent', trigger: 'manual' }]; } }));
  t.mock.method(ProposalEmailLog, 'countDocuments', async (query) => query.status === 'failed' ? 2 : 5);
  t.mock.method(Party, 'countDocuments', async (query) => query['proposalAutomation.enabled'] ? 3 : 12);
  let res = response();
  await getPartyEmailLogs({ params: { id: '507f1f77bcf86cd799439011' }, query: { limit: '10', status: 'sent' } }, res, (error) => { throw error; });
  assert.equal(res.result().body.data.logs.length, 1);
  res = response();
  await getPartyStats({}, res, (error) => { throw error; });
  assert.deepEqual(res.result().body.data, { totalParties: 12, activeAutomations: 3, proposalEmailsSent: 5, failedEmails: 2 });
});
