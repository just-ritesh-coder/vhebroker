const fs = require('node:fs/promises');
const { createEmailProvider } = require('./emailProviders');
const { buildProposalEmail } = require('./proposalEmailTemplates');
const { resolveEmailAttachmentAsset, verifyEmailAttachmentAssets } = require('../utils/emailAttachmentAssets');

const EMAIL_FORMAT_ATTACHMENT_KEYS = Object.freeze({
  first_time: Object.freeze(['companyProfile', 'gstCertificate', 'udyamCertificate', 'panCard', 'cancelledCheque']),
  daily: Object.freeze(['companyProfile']),
});

const EMAIL_ATTACHMENT_NAMES = Object.freeze({
  companyProfile: 'Veer-Hanuman-Express-Company-Profile.pdf',
  gstCertificate: 'Veer-Hanuman-Express-GST-Certificate.pdf',
  udyamCertificate: 'Veer-Hanuman-Express-Udyam-Certificate.pdf',
  panCard: 'Veer-Hanuman-Express-PAN-Card.pdf',
  cancelledCheque: 'Veer-Hanuman-Express-Cancelled-Cheque.jpeg',
});

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function sanitizeEmailError(error) {
  if (error?.code === 'EMAIL_ATTACHMENT_UNAVAILABLE') return 'EMAIL_ATTACHMENT_UNAVAILABLE: A required email attachment is unavailable. Check the server email assets and try again.';
  const code = String(error?.code || error?.responseCode || 'SMTP_SEND_FAILED').replace(/[^A-Z0-9_-]/gi, '').slice(0, 40);
  const message = String(error?.message || 'Email delivery failed')
    .replace(/(?:pass(word)?|auth|user(name)?|token|secret|api[-_ ]?key|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/(?:[A-Z]:\\|\/)[^\s:]+(?:[\\/][^\s:]+)*/gi, '[path-redacted]')
    .replace(/(?:smtp|smtps|https?):\/\/[^\s]+/gi, '[url-redacted]')
    .slice(0, 240);
  return `${code}: ${message}`;
}

async function resolveEmailAttachments(emailFormat) {
  const assetKeys = EMAIL_FORMAT_ATTACHMENT_KEYS[emailFormat];
  if (!assetKeys) throw Object.assign(new Error('Email format must be first_time or daily'), { code: 'INVALID_EMAIL_FORMAT' });
  try {
    const verified = await verifyEmailAttachmentAssets(assetKeys);
    return await Promise.all(verified.map(async (asset, index) => {
      const assetKey = assetKeys[index];
      const resolved = resolveEmailAttachmentAsset(assetKey);
      const content = await fs.readFile(resolved.path);
      return {
        filename: EMAIL_ATTACHMENT_NAMES[assetKey],
        contentType: asset.contentType,
        content: content.toString('base64'),
      };
    }));
  } catch (error) {
    if (error?.code === 'INVALID_EMAIL_FORMAT') throw error;
    throw Object.assign(new Error('A required email attachment is unavailable'), { code: 'EMAIL_ATTACHMENT_UNAVAILABLE' });
  }
}

async function sendProposalEmail({ party, emailFormat, occurrenceKey, providerOptions } = {}) {
  const email = buildProposalEmail(emailFormat, party);
  if (!validEmail(party?.email)) throw Object.assign(new Error('Party email is invalid'), { code: 'INVALID_PARTY_EMAIL' });
  const attachments = await resolveEmailAttachments(emailFormat);
  const providerName = String(process.env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase();
  if (process.env.PROPOSAL_EMAIL_DRY_RUN !== 'false') {
    return { success: true, provider: providerName || 'smtp', messageId: 'dry-run', emailFormat, attachmentCount: attachments.length };
  }
  const provider = createEmailProvider(providerOptions);
  return provider.send({
    to: party.email.trim(),
    subject: email.subject,
    text: email.text,
    html: email.html,
    headers: occurrenceKey ? { 'X-VHE-Automation-Occurrence': occurrenceKey } : undefined,
    attachments,
  });
}

module.exports = { EMAIL_FORMAT_ATTACHMENT_KEYS, EMAIL_ATTACHMENT_NAMES, resolveEmailAttachments, sendProposalEmail, sanitizeEmailError, validEmail };
