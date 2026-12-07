const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

function required(name) {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error(`${name} is not configured`);
  return value.trim();
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function sanitizeEmailError(error) {
  const code = String(error?.code || error?.responseCode || 'SMTP_SEND_FAILED').replace(/[^A-Z0-9_-]/gi, '').slice(0, 40);
  const message = String(error?.message || 'Email delivery failed')
    .replace(/(?:pass(word)?|auth|user(name)?|token|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/\b(?:smtp|smtps):\/\/[^\s]+/gi, '[smtp-redacted]')
    .slice(0, 240);
  return `${code}: ${message}`;
}

function createTransport() {
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: required('SMTP_HOST'),
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: { user: required('SMTP_USER'), pass: required('SMTP_PASSWORD') },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

async function sendProposalEmail({ party, occurrenceKey }) {
  if (!validEmail(party?.email)) throw Object.assign(new Error('Party email is invalid'), { code: 'INVALID_PARTY_EMAIL' });
  const pdfPath = path.resolve(required('PROPOSAL_PDF_PATH'));
  if (!fs.existsSync(pdfPath)) throw Object.assign(new Error('Approved proposal PDF is unavailable'), { code: 'PROPOSAL_PDF_MISSING' });
  const subject = process.env.PROPOSAL_EMAIL_SUBJECT || 'Veer Hanuman Express Business Proposal';
  const from = required('SMTP_FROM');
  const transport = createTransport();
  return transport.sendMail({
    from,
    to: party.email.trim(),
    subject,
    text: `Dear ${party.contactPerson || party.companyName},\n\nPlease find attached the Veer Hanuman Express business proposal.\n\nRegards,\nVeer Hanuman Express`,
    headers: occurrenceKey ? { 'X-VHE-Automation-Occurrence': occurrenceKey } : undefined,
    attachments: [{ filename: process.env.PROPOSAL_PDF_FILENAME || path.basename(pdfPath), path: pdfPath }],
  });
}

module.exports = { sendProposalEmail, sanitizeEmailError, validEmail };
