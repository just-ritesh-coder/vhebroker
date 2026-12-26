const test = require('node:test');
const assert = require('node:assert/strict');
const { Party, ProposalEmailLog } = require('../models');
const { getParties, createParty, updatePartyStatus, updateProposalAutomation, getPartyEmailLogs, getPartyStats, checkPartyDuplicates, sendPartyProposal, partyPayload, validatePartyInput } = require('../controllers/partyController');
const partyRoutes = require('../routes/partyRoutes');
const proposalEmailService = require('../services/proposalEmailService');

test('proposal email format is optional for historical logs and validates current semantic identifiers', () => {
  const base = { party: '507f1f77bcf86cd799439011', recipientEmail: 'test@example.com', trigger: 'manual', status: 'sent' };
  const historicalLog = new ProposalEmailLog(base);
  assert.equal(historicalLog.validateSync(), undefined);
  assert.deepEqual(historicalLog.recipientEmails, []);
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
  const party = { _id: '507f1f77bcf86cd799439011', companyName: 'Test Co', contactPerson: 'Test Contact', email: 'primary@example.com', emails: ['primary@example.com', 'secondary@example.com', 'third@example.com', 'SECONDARY@example.com'] };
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
  assert.equal(logs[0].recipientEmail, 'primary@example.com');
  assert.deepEqual(logs[0].recipientEmails, ['primary@example.com', 'secondary@example.com', 'third@example.com']);
  assert.ok(logs.every((entry) => entry.recipientEmails.length === 3));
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
  const party = { _id: '507f1f77bcf86cd799439011', companyName: 'Test Co', email: 'primary@example.com', emails: ['primary@example.com', 'secondary@example.com', 'third@example.com'] };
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
  const party = { _id: '507f1f77bcf86cd799439011', companyName: 'Test Co', email: 'primary@example.com', emails: ['primary@example.com', 'secondary@example.com', 'third@example.com'] };
  let log;
  t.mock.method(Party, 'findById', async () => party);
  t.mock.method(Party, 'findByIdAndUpdate', async () => party);
  t.mock.method(proposalEmailService, 'sendProposalEmail', async () => { throw Object.assign(new Error('local path unavailable'), { code: 'EMAIL_ATTACHMENT_UNAVAILABLE' }); });
  t.mock.method(ProposalEmailLog, 'create', async (entry) => { log = entry; return entry; });
  const res = response();
  await sendPartyProposal({ params: { id: party._id }, body: { emailFormat: 'first_time' }, identity: { accountType: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 502);
  assert.equal(log.emailFormat, 'first_time');
  assert.deepEqual(log.recipientEmails, ['primary@example.com', 'secondary@example.com', 'third@example.com']);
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
  assert.equal(receivedQuery.$or.length, 6);
});

test('normalizes and persists multiple emails and mobiles while mirroring primary fields', () => {
  const payload = partyPayload({
    companyName: 'Acme',
    emails: ['  PRIMARY@Example.COM ', 'secondary@example.com', 'PRIMARY@example.com'],
    mobiles: ['+91 98765 43210', '09876543210', '9123456789'],
  });
  assert.deepEqual(payload.emails, ['primary@example.com', 'secondary@example.com']);
  assert.deepEqual(payload.mobiles, ['9876543210', '9123456789']);
  assert.equal(payload.email, 'primary@example.com');
  assert.equal(payload.mobile, '9876543210');
});

test('accepts supported Indian mobile formats and rejects alphabetic or unrelated symbols', () => {
  const payload = partyPayload({
    companyName: 'Formats',
    email: 'formats@example.com',
    mobiles: ['9876543210', '09876543210', '+91 98765 43210'],
  });
  assert.deepEqual(payload.mobiles, ['9876543210']);
  assert.deepEqual(validatePartyInput({ companyName: 'Formats', email: 'formats@example.com', mobiles: ['abc9876543210'] }).mobiles, 'Please enter valid Indian mobile numbers');
  assert.deepEqual(validatePartyInput({ companyName: 'Formats', email: 'formats@example.com', mobiles: ['9876543210*'] }).mobiles, 'Please enter valid Indian mobile numbers');
  assert.deepEqual(validatePartyInput({ companyName: 'Formats', email: 'formats@example.com', mobiles: ['-9876543210'] }).mobiles, 'Please enter valid Indian mobile numbers');
});

test('empty contact arrays fall back to legacy singular contact values', () => {
  const payload = partyPayload({ companyName: 'Legacy', email: 'legacy@example.com', emails: [], mobile: '+91 98765 43210', mobiles: [] });
  assert.deepEqual(payload.emails, ['legacy@example.com']);
  assert.deepEqual(payload.mobiles, ['9876543210']);
  assert.equal(payload.email, 'legacy@example.com');
  assert.equal(payload.mobile, '9876543210');
});

test('validates Indian mobiles, malformed arrays and duplicate normalized mobiles', () => {
  assert.deepEqual(validatePartyInput({ companyName: 'Acme', emails: ['one@example.com'], mobiles: ['98765 43210', '09876543210'] }), {
    mobiles: 'Duplicate mobile numbers are not allowed',
  });
  assert.equal(validatePartyInput({ companyName: 'Acme', emails: ['one@example.com'], mobiles: ['5123456789'] }).mobiles, 'Please enter valid Indian mobile numbers');
  assert.equal(validatePartyInput({ companyName: 'Acme', emails: ['one@example.com'], mobiles: '9876543210' }).mobiles, 'Mobile numbers must be supplied as an array');
  assert.equal(validatePartyInput({ companyName: 'Acme', emails: [], mobiles: [] }).email, 'Email is required');
});

test('legacy singular email and mobile payloads remain compatible', () => {
  const payload = partyPayload({ companyName: 'Legacy', email: ' Legacy@Example.com ', mobile: '+91 98765 43210' });
  assert.deepEqual(payload.emails, ['legacy@example.com']);
  assert.deepEqual(payload.mobiles, ['9876543210']);
  assert.equal(payload.email, 'legacy@example.com');
  assert.equal(payload.mobile, '9876543210');
  assert.deepEqual(validatePartyInput({ companyName: 'Legacy', email: 'legacy@example.com', mobile: '9876543210' }), {});
});

test('search matches secondary email and mobile values', async (t) => {
  const queries = [];
  t.mock.method(Party, 'find', (query) => {
    queries.push(query);
    return { sort() { return this; }, skip() { return this; }, limit() { return this; }, async lean() { return []; } };
  });
  t.mock.method(Party, 'countDocuments', async () => 0);
  const res = response();
  await getParties({ query: { q: 'secondary@example.com' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.deepEqual(queries[0].$or.map((item) => Object.keys(item)[0]), ['companyName', 'contactPerson', 'email', 'emails', 'mobile', 'mobiles']);
});

test('duplicate checking matches a secondary mobile and includes the array in its projection', async (t) => {
  let projection;
  t.mock.method(Party, 'find', () => ({ select(value) { projection = value; return this; }, async lean() { return [{ _id: 'party-2', companyName: 'Acme', mobile: '9000000000', mobiles: ['9876543210'], gstin: '', city: 'Pune' }]; } }));
  const res = response();
  await checkPartyDuplicates({ body: { mobiles: ['+91 98765 43210'] } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(projection, '_id companyName contactPerson mobile mobiles gstin city');
  assert.equal(res.result().body.data.classification, 'exact_mobile');
});

test('duplicate checking includes the singular primary mobile even when it is absent from mobiles[]', async (t) => {
  t.mock.method(Party, 'find', () => ({ select() { return this; }, async lean() { return [{ _id: 'party-3', companyName: 'Acme', mobile: '9876543210', mobiles: ['9123456789'], gstin: '', city: 'Pune' }]; } }));
  const res = response();
  await checkPartyDuplicates({ body: { mobiles: ['98765-43210'] } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.equal(res.result().body.data.classification, 'exact_mobile');
});

test('proposal sending passes all party emails to the backend service', async (t) => {
  const originalDryRun = process.env.PROPOSAL_EMAIL_DRY_RUN;
  t.after(() => { if (originalDryRun === undefined) delete process.env.PROPOSAL_EMAIL_DRY_RUN; else process.env.PROPOSAL_EMAIL_DRY_RUN = originalDryRun; });
  const party = { _id: '507f1f77bcf86cd799439011', companyName: 'Acme', email: 'primary@example.com', emails: ['primary@example.com', 'secondary@example.com'] };
  let recipients;
  let sends = 0;
  t.mock.method(Party, 'findById', async () => party);
  t.mock.method(Party, 'findByIdAndUpdate', async () => party);
  t.mock.method(proposalEmailService, 'sendProposalEmail', async ({ party: inputParty }) => { sends += 1; recipients = inputParty.emails; return { provider: 'mock', messageId: 'multi-email-test' }; });
  t.mock.method(ProposalEmailLog, 'create', async (entry) => entry);
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'false';
  const res = response();
  await sendPartyProposal({ params: { id: party._id }, body: { emailFormat: 'daily' }, identity: { accountType: 'employee' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 200);
  assert.deepEqual(recipients, ['primary@example.com', 'secondary@example.com']);
  assert.equal(sends, 1);

  process.env.PROPOSAL_EMAIL_DRY_RUN = 'true';
  const dryRun = response();
  await sendPartyProposal({ params: { id: party._id }, body: { emailFormat: 'daily' }, identity: { accountType: 'employee' } }, dryRun, (error) => { throw error; });
  assert.equal(dryRun.result().status, 503);
  assert.equal(sends, 1, 'dry-run must not call the email provider');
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
  assert.equal(projection, '_id companyName contactPerson mobile mobiles gstin city');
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
    emails: 'Please enter valid email addresses',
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
