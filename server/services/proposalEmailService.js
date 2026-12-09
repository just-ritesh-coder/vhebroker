const fs = require('fs');
const path = require('path');
const { createEmailProvider } = require('./emailProviders');
const { personalizeProposalPdf } = require('./proposalPdfService');

function required(name) {
  const value = process.env[name];
  if (!value || !value.trim()) throw Object.assign(new Error(`${name} is not configured`), { code: `MISSING_${name}` });
  return value.trim();
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function sanitizeEmailError(error) {
  const code = String(error?.code || error?.responseCode || 'SMTP_SEND_FAILED').replace(/[^A-Z0-9_-]/gi, '').slice(0, 40);
  const message = String(error?.message || 'Email delivery failed')
    .replace(/(?:pass(word)?|auth|user(name)?|token|secret|api[-_ ]?key|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/\b(?:smtp|smtps|https?):\/\/[^\s]+/gi, '[url-redacted]')
    .slice(0, 240);
  return `${code}: ${message}`;
}

async function sendProposalEmail({ party, occurrenceKey, providerOptions } = {}) {
  if (!validEmail(party?.email)) throw Object.assign(new Error('Party email is invalid'), { code: 'INVALID_PARTY_EMAIL' });
  const pdfPath = path.resolve(required('PROPOSAL_PDF_PATH'));
  if (!fs.existsSync(pdfPath)) throw Object.assign(new Error('Approved proposal PDF is unavailable'), { code: 'PROPOSAL_PDF_MISSING' });
  const pdf = await personalizeProposalPdf({ party, pdfPath });
  const providerName = String(process.env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase();
  if (process.env.PROPOSAL_EMAIL_DRY_RUN !== 'false') {
    return { success: true, provider: providerName || 'smtp', messageId: 'dry-run' };
  }
  const subject = process.env.PROPOSAL_EMAIL_SUBJECT || 'Veer Hanuman Express Business Proposal';
  const provider = createEmailProvider(providerOptions);
  return provider.send({
    to: party.email.trim(),
    subject,
    text: `Dear ${party.contactPerson || party.companyName},\n\nPlease find attached the Veer Hanuman Express business proposal.\n\nRegards,\nVeer Hanuman Express`,
    headers: occurrenceKey ? { 'X-VHE-Automation-Occurrence': occurrenceKey } : undefined,
    attachments: [{ filename: process.env.PROPOSAL_PDF_FILENAME || 'Veer-Hanuman-Express-Proposal.pdf', content: pdf.toString('base64') }],
  });
}

module.exports = { sendProposalEmail, sanitizeEmailError, validEmail };
