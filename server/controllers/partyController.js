const mongoose = require('mongoose');
const { Party, ProposalEmailLog, Load } = require('../models');
const { nextSendAtForAutomation } = require('../utils/proposalSchedule');
const proposalEmailService = require('../services/proposalEmailService');
const { sanitizeEmailError, validEmail } = proposalEmailService;
const partyDuplicateUtils = import('../../shared/partyDuplicate.mjs');

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function partyPayload(body = {}) {
  return {
    companyName: body.companyName,
    contactPerson: body.contactPerson,
    email: body.email,
    mobile: body.mobile,
    gstin: body.gstin,
    address: body.address,
    city: body.city,
    state: body.state,
    notes: body.notes,
    ...(body.status ? { status: body.status } : {}),
  };
}

function validatePartyInput(body = {}) {
  const errors = {};
  const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  if (!companyName) errors.companyName = 'Company name is required';
  if (!email) errors.email = 'Email is required';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Please enter a valid email address';
  if (body.status !== undefined && !['active', 'inactive'].includes(String(body.status).toLowerCase())) {
    errors.status = 'Status must be active or inactive';
  }
  return errors;
}

function validationResponse(res, errors) {
  if (Object.keys(errors).length === 0) return null;
  return res.status(400).json({ success: false, error: { message: 'Validation failed', statusCode: 400, details: errors } });
}

const AUTOMATION_FREQUENCIES = ['daily', 'every2Days', 'every3Days', 'weekly'];

function validateAutomationInput(body = {}) {
  const errors = {};
  if (body.frequency !== undefined && !AUTOMATION_FREQUENCIES.includes(body.frequency)) errors.frequency = 'Select a valid frequency';
  if (body.sendTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.sendTime)) errors.sendTime = 'Use HH:mm format';
  if (body.maxEmails !== undefined && (!Number.isInteger(Number(body.maxEmails)) || Number(body.maxEmails) < 1)) errors.maxEmails = 'Maximum emails must be a positive whole number';
  if (body.timezone !== undefined && body.timezone !== 'Asia/Kolkata') errors.timezone = 'Timezone must be Asia/Kolkata';
  return errors;
}

function invalidId(res) {
  return res.status(400).json({ success: false, error: { message: 'Invalid party ID format', statusCode: 400 } });
}

async function getParties(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const query = {};
    if (req.query.status && ['active', 'inactive'].includes(String(req.query.status).toLowerCase())) {
      query.status = String(req.query.status).toLowerCase();
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const regex = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      query.$or = [{ companyName: regex }, { contactPerson: regex }, { email: regex }, { mobile: regex }];
    }
    const automationFilter = String(req.query.automation || '').toLowerCase();
    if (automationFilter === 'active') query['proposalAutomation.enabled'] = true;
    if (automationFilter === 'paused') query['proposalAutomation.pausedAt'] = { $ne: null };
    if (automationFilter === 'never-sent') query['proposalAutomation.lastSentAt'] = null;
    if (automationFilter === 'failed') query['proposalAutomation.lastResult'] = { $in: ['failure', 'invalid_email'] };
    const [parties, total] = await Promise.all([
      Party.find(query).sort({ companyName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Party.countDocuments(query),
    ]);
    return res.json({ success: true, data: { parties, total, page, pages: Math.ceil(total / limit) || 1, limit } });
  } catch (error) { return next(error); }
}

function validatePartyDuplicateInput(body = {}) {
  const errors = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { errors: { body: 'Request body must be an object' } };
  for (const field of ['companyName', 'mobile', 'gstin']) {
    if (body[field] !== undefined && body[field] !== null && typeof body[field] !== 'string') errors[field] = 'Must be text';
  }
  const input = {
    companyName: typeof body.companyName === 'string' ? body.companyName.trim() : '',
    mobile: typeof body.mobile === 'string' ? body.mobile.trim() : '',
    gstin: typeof body.gstin === 'string' ? body.gstin.trim() : '',
  };
  if (!input.gstin && !input.mobile && !input.companyName) {
    errors.identity = 'Enter a company name, mobile number or GSTIN to check';
  }
  return { errors, input };
}

async function findPartyDuplicates(input, duplicateUtils = null) {
  // No normalized identity columns/indexes exist yet. Compare a narrow projection in memory;
  // this keeps legacy records compatible and avoids any mass data rewrite or unsafe regex.
  const parties = await Party.find({}).select('_id companyName contactPerson mobile gstin city').lean();
  const { matchPartyDuplicates } = duplicateUtils || await partyDuplicateUtils;
  return matchPartyDuplicates(input, parties);
}

async function checkPartyDuplicates(req, res, next) {
  try {
    const { errors, input } = validatePartyDuplicateInput(req.body);
    if (Object.keys(errors).length) return res.status(400).json({ success: false, error: { message: 'Validation failed', statusCode: 400, details: errors } });
    const duplicateUtils = await partyDuplicateUtils;
    if (!duplicateUtils.normalizeGstin(input.gstin) && !duplicateUtils.normalizePartyMobile(input.mobile) && !duplicateUtils.normalizePartyName(input.companyName)) {
      return res.status(400).json({ success: false, error: { message: 'Validation failed', statusCode: 400, details: { identity: 'Enter a company name, mobile number or GSTIN to check' } } });
    }
    const data = await findPartyDuplicates(input, duplicateUtils);
    return res.json({ success: true, data });
  } catch (error) { return next(error); }
}

async function getPartyStats(req, res, next) {
  try {
    const [totalParties, activeAutomations, proposalEmailsSent, failedEmails] = await Promise.all([
      Party.countDocuments({}),
      Party.countDocuments({ status: 'active', 'proposalAutomation.enabled': true }),
      ProposalEmailLog.countDocuments({ status: 'sent' }),
      ProposalEmailLog.countDocuments({ status: 'failed' }),
    ]);
    return res.json({ success: true, data: { totalParties, activeAutomations, proposalEmailsSent, failedEmails } });
  } catch (error) { return next(error); }
}

async function getPartyById(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return invalidId(res);
    const party = await Party.findById(req.params.id).lean();
    if (!party) return res.status(404).json({ success: false, error: { message: 'Party not found', statusCode: 404 } });
    return res.json({ success: true, data: party });
  } catch (error) { return next(error); }
}

async function createParty(req, res, next) {
  try {
    if (req.employee && req.body?.status !== undefined) {
      return res.status(403).json({ success: false, error: { message: 'Employees cannot set party status during creation', statusCode: 403 } });
    }
    const errors = validatePartyInput(req.body);
    if (validationResponse(res, errors)) return;
    const party = await Party.create(partyPayload(req.body));
    return res.status(201).json({ success: true, message: 'Party created successfully', data: party });
  } catch (error) { return next(error); }
}

async function updateParty(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return invalidId(res);
    const errors = validatePartyInput(req.body);
    if (validationResponse(res, errors)) return;
    const party = await Party.findByIdAndUpdate(req.params.id, partyPayload(req.body), { returnDocument: 'after', runValidators: true });
    if (!party) return res.status(404).json({ success: false, error: { message: 'Party not found', statusCode: 404 } });
    return res.json({ success: true, message: 'Party updated successfully', data: party });
  } catch (error) { return next(error); }
}

async function updatePartyStatus(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return invalidId(res);
    const status = String(req.body?.status || '').toLowerCase();
    if (!['active', 'inactive'].includes(status)) {
      return res.status(400).json({ success: false, error: { message: 'Status must be active or inactive', statusCode: 400 } });
    }
    const party = await Party.findByIdAndUpdate(req.params.id, { status }, { returnDocument: 'after', runValidators: true });
    if (!party) return res.status(404).json({ success: false, error: { message: 'Party not found', statusCode: 404 } });
    return res.json({ success: true, message: `Party ${status === 'active' ? 'activated' : 'deactivated'} successfully`, data: party });
  } catch (error) { return next(error); }
}

async function updateProposalAutomation(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return invalidId(res);
    const party = await Party.findById(req.params.id);
    if (!party) return res.status(404).json({ success: false, error: { message: 'Party not found', statusCode: 404 } });

    const action = req.body?.action || 'configure';
    if (!['configure', 'enable', 'pause', 'resume'].includes(action)) {
      return res.status(400).json({ success: false, error: { message: 'Invalid automation action', statusCode: 400 } });
    }
    const config = req.body?.config || {};
    const errors = validateAutomationInput(config);
    if (Object.keys(errors).length) return validationResponse(res, errors);
    if (['enable', 'resume'].includes(action) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(party.email || '').trim())) {
      return res.status(400).json({ success: false, error: { message: 'A valid party email is required before enabling automation', statusCode: 400 } });
    }

    const automation = party.proposalAutomation || {};
    if (config.frequency !== undefined) automation.frequency = config.frequency;
    if (config.sendTime !== undefined) automation.sendTime = config.sendTime;
    if (config.maxEmails !== undefined) automation.maxEmails = Number(config.maxEmails);
    automation.timezone = 'Asia/Kolkata';
    if (action === 'enable' || action === 'resume') {
      automation.enabled = true;
      automation.pausedAt = null;
    } else if (action === 'pause') {
      automation.enabled = false;
      automation.pausedAt = new Date();
    } else if (config.enabled !== undefined) {
      if (config.enabled && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(party.email || '').trim())) {
        return res.status(400).json({ success: false, error: { message: 'A valid party email is required before enabling automation', statusCode: 400 } });
      }
      automation.enabled = Boolean(config.enabled);
      if (automation.enabled) automation.pausedAt = null;
    }
    if (automation.enabled && action !== 'pause') automation.nextSendAt = nextSendAtForAutomation(new Date(), automation);
    if (action === 'pause') automation.nextSendAt = null;
    party.proposalAutomation = automation;
    await party.save();
    return res.json({ success: true, message: `Proposal automation ${automation.enabled ? 'enabled' : action === 'pause' ? 'paused' : 'updated'}`, data: party });
  } catch (error) { return next(error); }
}

async function getPartyEmailLogs(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return invalidId(res);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const query = { party: req.params.id };
    if (['sent', 'failed'].includes(req.query.status)) query.status = req.query.status;
    if (['manual', 'scheduled'].includes(req.query.trigger)) query.trigger = req.query.trigger;
    const logs = await ProposalEmailLog.find(query).sort({ timestamp: -1, _id: -1 }).limit(limit).lean();
    return res.json({ success: true, data: { logs } });
  } catch (error) { return next(error); }
}

async function sendPartyProposal(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return invalidId(res);
    const body = req.body || {};
    if (Object.keys(body).some((key) => key !== 'emailFormat')) return res.status(400).json({ success: false, error: { message: 'Only an email format may be selected', statusCode: 400 } });
    const emailFormat = body.emailFormat;
    if (!['first_time', 'daily'].includes(emailFormat)) return res.status(400).json({ success: false, error: { message: 'Select a valid email format', statusCode: 400 } });
    if (emailFormat === 'first_time' && req.identity?.accountType !== 'admin') return res.status(403).json({ success: false, error: { message: 'First-Time / Introduction email format is available to Admins only', statusCode: 403 } });
    const party = await Party.findById(req.params.id);
    if (!party) return res.status(404).json({ success: false, error: { message: 'Party not found', statusCode: 404 } });
    if (!validEmail(party.email)) return res.status(400).json({ success: false, error: { message: 'A valid party email is required before sending', statusCode: 400 } });
    if (process.env.PROPOSAL_EMAIL_DRY_RUN !== 'false') {
      return res.status(503).json({ success: false, error: { message: 'Proposal email sending is in dry-run mode', statusCode: 503 } });
    }
    try {
      const info = await proposalEmailService.sendProposalEmail({ party, emailFormat });
      let log = null;
      try { log = await ProposalEmailLog.create({ party: party._id, partyNameSnapshot: party.companyName, recipientEmail: party.email, trigger: 'manual', emailFormat, timestamp: new Date(), status: 'sent', provider: info?.provider || '', providerMessageId: String(info?.messageId || '').slice(0, 300) }); } catch (logError) { console.error('[Party Email] Sent email log write failed:', logError.message); }
      await Party.findByIdAndUpdate(party._id, { $set: { 'proposalAutomation.lastSentAt': new Date(), 'proposalAutomation.lastResult': 'success', 'proposalAutomation.lastError': '' } });
      return res.json({ success: true, message: 'Proposal email sent successfully', data: { log } });
    } catch (error) {
      const failureReason = sanitizeEmailError(error);
      const failedProvider = ['brevo', 'smtp'].includes(String(process.env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase()) ? String(process.env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase() : '';
      try { await ProposalEmailLog.create({ party: party._id, partyNameSnapshot: party.companyName, recipientEmail: party.email, trigger: 'manual', emailFormat, timestamp: new Date(), status: 'failed', provider: failedProvider, failureReason }); } catch (logError) { console.error('[Party Email] Failed email log write failed:', logError.message); }
      await Party.findByIdAndUpdate(party._id, { $set: { 'proposalAutomation.lastResult': 'failure', 'proposalAutomation.lastError': failureReason } });
      return res.status(502).json({ success: false, error: { message: 'Proposal email could not be sent', statusCode: 502, details: { reason: failureReason } } });
    }
  } catch (error) { return next(error); }
}

async function permanentlyDeleteParty(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return invalidId(res);
    const party = await Party.findById(req.params.id);
    if (!party) return res.status(404).json({ success: false, error: { message: 'Party not found', statusCode: 404 } });

    const force = req.query?.force === 'true';
    if (!force) {
      const [loads, proposalEmailLogs] = await Promise.all([
        Load.countDocuments({ $or: [{ 'consignor.party': party._id }, { 'consignee.party': party._id }, { 'consignors.party': party._id }, { 'consignees.party': party._id }] }),
        ProposalEmailLog.countDocuments({ party: party._id }),
      ]);
      const dependencies = [
        ...(loads ? [{ type: 'Loads / LRs', count: loads }] : []),
        ...(proposalEmailLogs ? [{ type: 'Proposal email history', count: proposalEmailLogs }] : []),
      ];
      if (dependencies.length) {
        return res.status(409).json({
          success: false,
          error: {
            message: 'Cannot permanently delete this Party because linked business history exists. Deactivate it instead.',
            statusCode: 409,
            details: { dependencies },
          },
        });
      }
    }

    const deleted = await Party.findOneAndDelete({ _id: party._id });
    if (!deleted) return res.status(404).json({ success: false, error: { message: 'Party not found', statusCode: 404 } });
    return res.json({ success: true, message: 'Party permanently deleted' });
  } catch (error) { return next(error); }
}

module.exports = { getParties, getPartyStats, getPartyById, createParty, updateParty, updatePartyStatus, updateProposalAutomation, getPartyEmailLogs, sendPartyProposal, permanentlyDeleteParty, checkPartyDuplicates, findPartyDuplicates, validatePartyDuplicateInput, validatePartyInput, partyPayload };
