const test = require('node:test');
const assert = require('node:assert/strict');
const { Party, ProposalEmailLog } = require('../models');
const { getParties, createParty, updatePartyStatus, updateProposalAutomation, getPartyEmailLogs, getPartyStats, checkPartyDuplicates, sendPartyProposal } = require('../controllers/partyController');
const partyRoutes = require('../routes/partyRoutes');
const proposalEmailService = require('../services/proposalEmailService');

test('proposal email format is optional for historical logs and validates current semantic identifiers', () => {
  const base = { party: '507f1f77bcf86cd799439011', recipientEmail: 'test@example.com', trigger: 'manual', status: 'sent' };
  assert.equal(new ProposalEmailLog(base).validateSync(), undefined);
  assert.equal(new ProposalEmailLog({ ...base, emailFormat: 'first_time' }).validateSync(), undefined);
  assert.equal(new ProposalEmailLog({ ...base, emailFormat: 'daily' }).validateSync(), undefined);
  assert.match(new ProposalEmailLog({ ...base, emailFormat: 'other' }).validateSync().message, /emailFormat/);
});

function response() {
  let statusCode = 200;
  let body;
  return {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; return this; },
    result() { return { status: statusCode, body }; },
  };
}

test('manual proposal send validates the semantic format and logs the format used', async (t) => {
  const originalDryRun = process.env.PROPOSAL_EMAIL_DRY_RUN;
  t.after(() => { if (originalDryRun === undefined) delete process.env.PROPOSAL_EMAIL_DRY_RUN; else process.env.PROPOSAL_EMAIL_DRY_RUN = originalDryRun; });
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'false';
  const party = { _id: '507f1f77bcf86cd799439011', companyName: 'Test Co', contactPerson: 'Test Contact', email: 'test@example.com' };
  const sent = []; const logs = [];
  t.mock.method(Party, 'findById', async () => party);
  t.mock.method(Party, 'findByIdAndUpdate', async () => party);
  t.mock.method(proposalEmailService, 'sendProposalEmail', async ({ emailFormat }) => { sent.push(emailFormat); return { provider: 'mock', messageId: `mock-${emailFormat}` }; });
  t.mock.method(ProposalEmailLog, 'create', async (entry) => { logs.push(entry); return entry; });

  for (const [accountType, emailFormat] of [['admin', 'first_time'], ['admin', 'daily'], ['employee', 'daily']]) {
    const res = response();
    await sendPartyProposal({ params: { id: party._id }, body: { emailFormat }, identity: { accountType } }, res, (error) => { throw error; });
    assert.equal(res.result().status, 200);
  }
  assert.deepEqual(sent, ['first_time', 'daily', 'daily']);
  assert.deepEqual(logs.map((entry) => entry.emailFormat), ['first_time', 'daily', 'daily']);
  assert.ok(logs.every((entry) => entry.trigger === 'manual' && entry.status === 'sent'));
});

test('manual send rejects unknown formats, arbitrary attachment input, and Employee first-time format', async (t) => {
  const originalDryRun = process.env.PROPOSAL_EMAIL_DRY_RUN;
  t.after(() => { if (originalDryRun === undefined) delete process.env.PROPOSAL_EMAIL_DRY_RUN; else process.env.PROPOSAL_EMAIL_DRY_RUN = originalDryRun; });
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'false';
  t.mock.method(proposalEmailService, 'sendProposalEmail', () => assert.fail('invalid or unauthorized requests must not send'));
  for (const [identity, body, expectedStatus] of [
    [{ accountType: 'admin' }, { emailFormat: 'other' }, 400],
    [{ accountType: 'admin' }, { emailFormat: 'daily', attachments: ['C:\\secret.pdf'] }, 400],
    [{ accountType: 'admin' }, { emailFormat: 'first_time', attachmentPath: 'C:\\secret.pdf' }, 400],
    [{ accountType: 'admin' }, { emailFormat: 'first_time', attachmentUrl: 'https://example.com/file.pdf' }, 400],
    [{ accountType: 'employee' }, { emailFormat: 'first_time' }, 403],
  ]) {
    const res = response();
    await sendPartyProposal({ params: { id: '507f1f77bcf86cd799439011' }, body, identity }, res, (error) => { throw error; });
    assert.equal(res.result().status, expectedStatus);
  }
});

test('manual send preserves dry-run protection and never calls the provider', async (t) => {
  const originalDryRun = process.env.PROPOSAL_EMAIL_DRY_RUN;
  t.after(() => { if (originalDryRun === undefined) delete process.env.PROPOSAL_EMAIL_DRY_RUN; else process.env.PROPOSAL_EMAIL_DRY_RUN = originalDryRun; });
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'true';
  const party = { _id: '507f1f77bcf86cd799439011', companyName: 'Test Co', email: 'test@example.com' };
  t.mock.method(Party, 'findById', async () => party);
  t.mock.method(proposalEmailService, 'sendProposalEmail', () => assert.fail('dry-run must block send'));
  const res = response();
  await sendPartyProposal({ params: { id: party._id }, body: { emailFormat: 'daily' }, identity: { accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 503);
});

test('manual attachment failure is logged with its selected format and a path-free actionable reason', async (t) => {
  const originalDryRun = process.env.PROPOSAL_EMAIL_DRY_RUN;
  t.after(() => { if (originalDryRun === undefined) delete process.env.PROPOSAL_EMAIL_DRY_RUN; else process.env.PROPOSAL_EMAIL_DRY_RUN = originalDryRun; });
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'false';
  const party = { _id: '507f1f77bcf86cd799439011', companyName: 'Test Co', email: 'test@example.com' };
  let log;
  t.mock.method(Party, 'findById', async () => party);
  t.mock.method(Party, 'findByIdAndUpdate', async () => party);
  t.mock.method(proposalEmailService, 'sendProposalEmail', async () => { throw Object.assign(new Error('local path unavailable'), { code: 'EMAIL_ATTACHMENT_UNAVAILABLE' }); });
  t.mock.method(ProposalEmailLog, 'create', async (entry) => { log = entry; return entry; });
  const res = response();
  await sendPartyProposal({ params: { id: party._id }, body: { emailFormat: 'first_time' }, identity: { accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 502);
  assert.equal(log.emailFormat, 'first_time');
  assert.match(log.failureReason, /EMAIL_ATTACHMENT_UNAVAILABLE/);
  assert.doesNotMatch(log.failureReason, /local path unavailable|[A-Z]:\\/);
});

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

test('authenticated duplicate check returns only the intended Party candidate fields and performs no writes', async (t) => {
  const party = { _id: 'party-1', companyName: 'ABC Transport Pvt. Ltd.', contactPerson: 'A Contact', mobile: '+91 98765 43210', gstin: '27ABCDE1234F1Z5', city: 'Mumbai', email: 'private@example.com', address: 'Private address', password: 'never' };
  let projection;
  t.mock.method(Party, 'find', (query) => {
    assert.deepEqual(query, {});
    return { select(value) { projection = value; return this; }, async lean() { return [party]; } };
  });
  t.mock.method(Party, 'create', () => assert.fail('Duplicate checking must not create a Party'));
  t.mock.method(Party, 'findByIdAndUpdate', () => assert.fail('Duplicate checking must not update a Party'));
  const req = { body: { companyName: 'abc transport pvt ltd', mobile: '98765-43210', gstin: '27abcde1234f1z5' } };
  const res = response();
  await checkPartyDuplicates(req, res, (error) => { throw error; });
  const result = res.result();
  assert.equal(result.status, 200);
  assert.equal(projection, '_id companyName contactPerson mobile gstin city');
  assert.equal(result.body.data.classification, 'exact_gstin');
  assert.equal(result.body.data.autoSelectable, true);
  assert.deepEqual(result.body.data.candidates[0], {
    id: 'party-1', companyName: 'ABC Transport Pvt. Ltd.', contactPerson: 'A Contact',
    mobile: '+91 98765 43210', gstin: '27ABCDE1234F1Z5', city: 'Mumbai', matchTypes: ['exact_gstin', 'exact_mobile'],
  });
  assert.equal('email' in result.body.data.candidates[0], false);
  assert.equal('address' in result.body.data.candidates[0], false);
  assert.equal('password' in result.body.data.candidates[0], false);
});

test('duplicate check rejects malformed/empty identity input without querying or writing', async (t) => {
  t.mock.method(Party, 'find', () => assert.fail('Invalid identity input must not query Parties'));
  t.mock.method(Party, 'create', () => assert.fail('Duplicate check must not create a Party'));
  for (const body of [{}, { companyName: '  ' }, { companyName: '---' }, { mobile: 12345 }, null]) {
    const res = response();
    await checkPartyDuplicates({ body }, res, (error) => { throw error; });
    assert.equal(res.result().status, 400);
  }
});

test('Party duplicate-check route remains behind shared authentication', () => {
  const route = partyRoutes.stack.find((entry) => entry.route?.path === '/check-duplicate' && entry.route.methods.post);
  assert.ok(route);
  assert.equal(route.route.stack[0].name, 'checkPartyDuplicates');
  assert.ok(partyRoutes.stack.some((entry) => entry.name === 'authenticateAny'));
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

test('proposal email history retrieval does not populate or require the Party master', async (t) => {
  const log = { party: '507f1f77bcf86cd799439011', recipientEmail: 'historical@example.com', status: 'sent', trigger: 'manual', timestamp: new Date('2026-12-14T00:00:00.000Z') };
  t.mock.method(Party, 'findById', () => assert.fail('Email history must not require the Party master'));
  t.mock.method(ProposalEmailLog, 'find', () => ({ sort() { return this; }, limit() { return this; }, async lean() { return [log]; } }));
  const res = response();
  await getPartyEmailLogs({ params: { id: log.party }, query: {} }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.deepEqual(res.result().body.data.logs, [log]);
});
