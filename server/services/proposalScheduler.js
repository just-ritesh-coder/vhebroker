const { Party } = require('../models');
const { sendProposalEmail, sanitizeEmailError, validEmail, partyEmailRecipients } = require('./proposalEmailService');
const { nextSendAtForAutomation, occurrenceKey } = require('../utils/proposalSchedule');

function schedulerConfig(env = process.env) {
  return {
    enabled: env.PROPOSAL_SCHEDULER_ENABLED === 'true',
    dryRun: env.PROPOSAL_EMAIL_DRY_RUN !== 'false',
    maxPerRun: Math.min(100, Math.max(1, Number.parseInt(env.PROPOSAL_MAX_PER_RUN || '10', 10) || 10)),
  };
}

async function runProposalScheduler({ now = new Date(), PartyModel = Party, EmailLogModel = null, sendEmail = sendProposalEmail, env = process.env, logger = console } = {}) {
  const config = schedulerConfig(env);
  if (!config.enabled) return { skipped: true, reason: 'disabled', attempted: 0, sent: 0, failed: 0 };

  const candidates = await PartyModel.find({
    status: 'active',
    'proposalAutomation.enabled': true,
    'proposalAutomation.nextSendAt': { $ne: null, $lte: now },
  }).sort({ 'proposalAutomation.nextSendAt': 1, _id: 1 }).limit(config.maxPerRun).lean();

  const result = { skipped: false, attempted: 0, sent: 0, failed: 0, dryRun: config.dryRun };
  const writeLog = async (entry) => {
    if (!EmailLogModel) return;
    try { await EmailLogModel.create(entry); } catch (error) { logger.error(`[Proposal Scheduler] email log write failed: ${sanitizeEmailError(error)}`); }
  };
  for (const candidate of candidates) {
    const automation = candidate.proposalAutomation || {};
    if (Number(automation.emailsSent || 0) >= Number(automation.maxEmails || 1)) continue;
    const scheduledAt = automation.nextSendAt;
    const scheduledKey = occurrenceKey(scheduledAt);
    if (automation.lastAttemptOccurrenceKey === scheduledKey) continue;
    result.attempted += 1;

    if (config.dryRun) {
      logger.info(`[Proposal Scheduler] dry-run would email party ${candidate._id}`);
      continue;
    }

    const claimed = await PartyModel.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'active',
        'proposalAutomation.enabled': true,
        'proposalAutomation.nextSendAt': scheduledAt,
        'proposalAutomation.lastAttemptOccurrenceKey': { $ne: scheduledKey },
      },
      { $set: { 'proposalAutomation.lastAttemptAt': now, 'proposalAutomation.lastAttemptOccurrenceKey': scheduledKey, 'proposalAutomation.lastResult': 'pending', 'proposalAutomation.lastError': '' } },
      { returnDocument: 'after' }
    );
    if (!claimed) continue;

    const recipients = partyEmailRecipients(claimed);
    if (!recipients.length || recipients.some((recipient) => !validEmail(recipient))) {
      await PartyModel.findOneAndUpdate({ _id: claimed._id }, { $set: { 'proposalAutomation.enabled': false, 'proposalAutomation.lastResult': 'invalid_email', 'proposalAutomation.lastError': 'Party email is invalid', 'proposalAutomation.nextSendAt': null } });
      await writeLog({ party: claimed._id, partyNameSnapshot: claimed.companyName, recipientEmail: recipients[0] || claimed.email || '', recipientEmails: recipients, trigger: 'scheduled', emailFormat: 'daily', scheduledOccurrence: scheduledKey, timestamp: now, status: 'failed', failureReason: 'INVALID_PARTY_EMAIL' });
      result.failed += 1;
      continue;
    }

    try {
      const info = await sendEmail({ party: claimed, emailFormat: 'daily', occurrenceKey: scheduledKey });
      const next = nextSendAtForAutomation(now, claimed.proposalAutomation);
      await PartyModel.findOneAndUpdate({ _id: claimed._id }, {
        $inc: { 'proposalAutomation.emailsSent': 1 },
        $set: { 'proposalAutomation.lastResult': 'success', 'proposalAutomation.lastSentAt': now, 'proposalAutomation.lastError': '', 'proposalAutomation.nextSendAt': next },
      });
      await writeLog({ party: claimed._id, partyNameSnapshot: claimed.companyName, recipientEmail: recipients[0] || claimed.email || '', recipientEmails: recipients, trigger: 'scheduled', emailFormat: 'daily', scheduledOccurrence: scheduledKey, timestamp: now, status: 'sent', provider: info?.provider || '', providerMessageId: String(info?.messageId || '').slice(0, 300) });
      result.sent += 1;
    } catch (error) {
      const safeError = sanitizeEmailError(error);
      const next = nextSendAtForAutomation(now, claimed.proposalAutomation);
      await PartyModel.findOneAndUpdate({ _id: claimed._id }, {
        $set: { 'proposalAutomation.lastResult': 'failure', 'proposalAutomation.lastError': safeError, 'proposalAutomation.nextSendAt': next },
      });
      const failedProvider = ['brevo', 'smtp'].includes(String(env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase()) ? String(env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase() : '';
      await writeLog({ party: claimed._id, partyNameSnapshot: claimed.companyName, recipientEmail: recipients[0] || claimed.email || '', recipientEmails: recipients, trigger: 'scheduled', emailFormat: 'daily', scheduledOccurrence: scheduledKey, timestamp: now, status: 'failed', provider: failedProvider, failureReason: safeError });
      logger.error(`[Proposal Scheduler] party ${claimed._id} failed: ${safeError}`);
      result.failed += 1;
    }
  }
  return result;
}

module.exports = { runProposalScheduler, schedulerConfig };
