const test = require('node:test');
const assert = require('node:assert/strict');
const { nextSendAtForAutomation } = require('../utils/proposalSchedule');
const { runProposalScheduler } = require('../services/proposalScheduler');

function chain(value) {
  return { sort() { return this; }, limit() { return this; }, async lean() { return value; } };
}

test('calculates daily schedule in Asia/Kolkata', () => {
  const beforeSend = nextSendAtForAutomation(new Date('2026-12-07T03:00:00.000Z'), { frequency: 'daily', sendTime: '10:00' });
  const afterSend = nextSendAtForAutomation(new Date('2026-12-07T05:00:00.000Z'), { frequency: 'daily', sendTime: '10:00' });
  assert.equal(beforeSend.toISOString(), '2026-12-07T04:30:00.000Z');
  assert.equal(afterSend.toISOString(), '2026-12-08T04:30:00.000Z');
});

test('dry-run is safe and does not call email service', async (t) => {
  let query;
  const model = {
    find(value) { query = value; return chain([{ _id: 'due', proposalAutomation: { enabled: true, nextSendAt: new Date('2026-12-07T04:30:00.000Z'), emailsSent: 0, maxEmails: 2 } }]); },
  };
  const sendEmail = t.mock.fn(async () => assert.fail('dry-run must not send'));
  const result = await runProposalScheduler({ now: new Date('2026-12-07T05:00:00.000Z'), PartyModel: model, sendEmail, env: { PROPOSAL_SCHEDULER_ENABLED: 'true', PROPOSAL_EMAIL_DRY_RUN: 'true', PROPOSAL_MAX_PER_RUN: '10' }, logger: { info() {}, error() {} } });
  assert.equal(result.dryRun, true);
  assert.equal(sendEmail.mock.calls.length, 0);
  assert.equal(query.status, 'active');
  assert.equal(query['proposalAutomation.enabled'], true);
});

test('claims one due party, sends once, increments count and schedules next occurrence', async (t) => {
  const dueAt = new Date('2026-12-07T04:30:00.000Z');
  const party = { _id: 'due', email: 'test-recipient@example.com', emails: ['test-recipient@example.com', 'copy@example.com', 'COPY@example.com', 'third@example.com'], companyName: 'Test Co', proposalAutomation: { enabled: true, frequency: 'every2Days', sendTime: '10:00', nextSendAt: dueAt, emailsSent: 0, maxEmails: 2, lastAttemptOccurrenceKey: '' } };
  const updates = [];
  const logs = [];
  const model = {
    find() { return chain([party]); },
    async findOneAndUpdate(query, update) {
      updates.push({ query, update });
      return updates.length === 1 ? party : party;
    },
  };
  const EmailLogModel = { async create(entry) { logs.push(entry); return entry; } };
  const sendEmail = t.mock.fn(async () => ({ messageId: 'test-message' }));
  const result = await runProposalScheduler({ now: new Date('2026-12-07T05:00:00.000Z'), PartyModel: model, EmailLogModel, sendEmail, env: { PROPOSAL_SCHEDULER_ENABLED: 'true', PROPOSAL_EMAIL_DRY_RUN: 'false', PROPOSAL_MAX_PER_RUN: '1' }, logger: { info() {}, error() {} } });
  assert.equal(result.sent, 1);
  assert.equal(result.failed, 0);
  assert.equal(sendEmail.mock.calls.length, 1);
  assert.equal(sendEmail.mock.calls[0].arguments[0].emailFormat, 'daily');
  assert.deepEqual(sendEmail.mock.calls[0].arguments[0].party.emails, party.emails);
  assert.equal(updates.length, 2);
  assert.equal(updates[0].update.$set['proposalAutomation.lastResult'], 'pending');
  assert.equal(updates[1].update.$inc['proposalAutomation.emailsSent'], 1);
  assert.equal(updates[1].update.$set['proposalAutomation.nextSendAt'].toISOString(), '2026-12-09T04:30:00.000Z');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].partyNameSnapshot, party.companyName);
  assert.equal(logs[0].recipientEmail, party.email);
  assert.deepEqual(logs[0].recipientEmails, ['test-recipient@example.com', 'copy@example.com', 'third@example.com']);
  assert.equal(logs[0].status, 'sent');
  assert.equal(logs[0].emailFormat, 'daily');
});

test('records SMTP failure without incrementing emails', async (t) => {
  const dueAt = new Date('2026-12-07T04:30:00.000Z');
  const party = { _id: 'failed', email: 'test-recipient@example.com', emails: ['test-recipient@example.com', 'copy@example.com', 'third@example.com'], companyName: 'Test Co', proposalAutomation: { enabled: true, frequency: 'weekly', sendTime: '10:00', nextSendAt: dueAt, emailsSent: 0, maxEmails: 2, lastAttemptOccurrenceKey: '' } };
  const updates = [];
  const logs = [];
  const model = { find() { return chain([party]); }, async findOneAndUpdate(query, update) { updates.push(update); return party; } };
  const EmailLogModel = { async create(entry) { logs.push(entry); return entry; } };
  const result = await runProposalScheduler({ now: new Date('2026-12-07T05:00:00.000Z'), PartyModel: model, EmailLogModel, sendEmail: async () => { throw Object.assign(new Error('password=secret failed'), { code: 'EAUTH' }); }, env: { PROPOSAL_SCHEDULER_ENABLED: 'true', PROPOSAL_EMAIL_DRY_RUN: 'false' }, logger: { info() {}, error() {} } });
  assert.equal(result.failed, 1);
  assert.equal(updates.length, 2);
  assert.equal(updates[1].$inc, undefined);
  assert.match(updates[1].$set['proposalAutomation.lastError'], /^EAUTH:/);
  assert.doesNotMatch(updates[1].$set['proposalAutomation.lastError'], /secret/);
  assert.equal(updates[1].$set['proposalAutomation.nextSendAt'].toISOString(), '2026-12-14T04:30:00.000Z');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].partyNameSnapshot, party.companyName);
  assert.equal(logs[0].recipientEmail, party.email);
  assert.deepEqual(logs[0].recipientEmails, ['test-recipient@example.com', 'copy@example.com', 'third@example.com']);
  assert.equal(logs[0].status, 'failed');
  assert.equal(logs[0].emailFormat, 'daily');
});

test('scheduled invalid-email failure keeps the available Party-name snapshot in its history log', async () => {
  const party = { _id: 'invalid', email: 'bad-email', companyName: 'Invalid Recipient Co', proposalAutomation: { enabled: true, nextSendAt: new Date('2026-12-07T04:30:00.000Z'), emailsSent: 0, maxEmails: 1, lastAttemptOccurrenceKey: '' } };
  const logs = [];
  const model = { find() { return chain([party]); }, async findOneAndUpdate() { return party; } };
  const result = await runProposalScheduler({
    now: new Date('2026-12-07T05:00:00.000Z'),
    PartyModel: model,
    EmailLogModel: { async create(entry) { logs.push(entry); return entry; } },
    sendEmail: async () => assert.fail('invalid addresses must not be sent'),
    env: { PROPOSAL_SCHEDULER_ENABLED: 'true', PROPOSAL_EMAIL_DRY_RUN: 'false' },
    logger: { info() {}, error() {} },
  });
  assert.equal(result.failed, 1);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].partyNameSnapshot, party.companyName);
  assert.equal(logs[0].recipientEmail, party.email);
  assert.equal(logs[0].failureReason, 'INVALID_PARTY_EMAIL');
  assert.equal(logs[0].emailFormat, 'daily');
});

test('queries only active, enabled and due parties and skips duplicate occurrence', async (t) => {
  let query;
  const dueAt = new Date('2026-12-07T04:30:00.000Z');
  const model = {
    find(value) {
      query = value;
      return chain([{ _id: 'duplicate', email: 'test@example.com', proposalAutomation: { enabled: true, nextSendAt: dueAt, emailsSent: 0, maxEmails: 2, lastAttemptOccurrenceKey: dueAt.toISOString() } }]);
    },
  };
  const sendEmail = t.mock.fn(async () => {});
  const result = await runProposalScheduler({ now: new Date('2026-12-07T05:00:00.000Z'), PartyModel: model, sendEmail, env: { PROPOSAL_SCHEDULER_ENABLED: 'true', PROPOSAL_EMAIL_DRY_RUN: 'false' }, logger: { info() {}, error() {} } });
  assert.equal(result.attempted, 0);
  assert.equal(sendEmail.mock.calls.length, 0);
  assert.equal(query.status, 'active');
  assert.equal(query['proposalAutomation.enabled'], true);
  assert.deepEqual(query['proposalAutomation.nextSendAt'].$lte, new Date('2026-12-07T05:00:00.000Z'));
});

test('does not process a party that has reached its maximum', async (t) => {
  const dueAt = new Date('2026-12-07T04:30:00.000Z');
  const model = { find() { return chain([{ _id: 'complete', email: 'test@example.com', proposalAutomation: { enabled: true, nextSendAt: dueAt, emailsSent: 2, maxEmails: 2 } }]); } };
  const sendEmail = t.mock.fn(async () => {});
  const result = await runProposalScheduler({ now: new Date('2026-12-07T05:00:00.000Z'), PartyModel: model, sendEmail, env: { PROPOSAL_SCHEDULER_ENABLED: 'true', PROPOSAL_EMAIL_DRY_RUN: 'false' }, logger: { info() {}, error() {} } });
  assert.equal(result.attempted, 0);
  assert.equal(sendEmail.mock.calls.length, 0);
});
