const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBrevoProvider, createEmailProvider } = require('../services/emailProviders');
const nodemailer = require('nodemailer');
const { createSmtpProvider } = require('../services/emailProviders');
const { sendProposalEmail, sanitizeEmailError } = require('../services/proposalEmailService');

test('Brevo provider posts normalized transactional payload with base64 attachment', async () => {
  let request;
  const provider = createBrevoProvider({
    env: { BREVO_API_KEY: 'server-only-key', BREVO_SENDER_EMAIL: 'sender@example.com', BREVO_SENDER_NAME: 'VHE' },
    fetchImpl: async (...args) => {
      request = args;
      return { ok: true, status: 201, async json() { return { messageId: '<brevo-message-id>' }; } };
    },
  });
  const result = await provider.send({ to: 'party@example.com', subject: 'Approved subject', text: 'Approved body', attachments: [{ filename: 'proposal.pdf', content: Buffer.from('pdf-bytes').toString('base64') }] });
  assert.deepEqual(result, { success: true, provider: 'brevo', messageId: '<brevo-message-id>' });
  assert.equal(request[0], 'https://api.brevo.com/v3/smtp/email');
  assert.equal(request[1].method, 'POST');
  assert.equal(request[1].headers['api-key'], 'server-only-key');
  const body = JSON.parse(request[1].body);
  assert.deepEqual(body.sender, { email: 'sender@example.com', name: 'VHE' });
  assert.deepEqual(body.to, [{ email: 'party@example.com' }]);
  assert.equal(body.subject, 'Approved subject');
  assert.equal(body.textContent, 'Approved body');
  assert.equal(body.attachment[0].content, Buffer.from('pdf-bytes').toString('base64'));
});

test('provider selection remains explicit and SMTP is still selectable', () => {
  assert.throws(() => createEmailProvider({ env: { EMAIL_PROVIDER: 'unknown' } }), /EMAIL_PROVIDER must be brevo or smtp/);
  assert.throws(() => createEmailProvider({ env: { EMAIL_PROVIDER: 'smtp' } }), /SMTP_HOST is not configured/);
});

test('SMTP provider remains structurally usable and receives decoded PDF bytes', async (t) => {
  let mail;
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async (value) => { mail = value; return { messageId: 'smtp-id' }; } }));
  const provider = createSmtpProvider({ env: { SMTP_HOST: 'smtp.example.com', SMTP_PORT: '587', SMTP_USER: 'user', SMTP_PASSWORD: 'password', SMTP_FROM: 'sender@example.com' } });
  const result = await provider.send({ to: 'party@example.com', subject: 's', text: 'b', attachments: [{ filename: 'proposal.pdf', content: Buffer.from('pdf').toString('base64') }] });
  assert.deepEqual(result, { success: true, provider: 'smtp', messageId: 'smtp-id' });
  assert.equal(mail.attachments[0].content.toString(), 'pdf');
});

test('Brevo HTTP errors and timeout are sanitized', async () => {
  const provider = createBrevoProvider({ env: { BREVO_API_KEY: 'secret-key', BREVO_SENDER_EMAIL: 'sender@example.com' }, fetchImpl: async () => ({ ok: false, status: 401, async json() { return { message: 'api-key=secret-key rejected' }; } }) });
  await assert.rejects(() => provider.send({ to: 'party@example.com', subject: 's', text: 'b' }), (error) => {
    const safe = sanitizeEmailError(error);
    assert.match(safe, /^BREVO_HTTP_ERROR:/);
    assert.doesNotMatch(safe, /secret-key/);
    return true;
  });

  const timeoutProvider = createBrevoProvider({
    env: { BREVO_API_KEY: 'secret-key', BREVO_SENDER_EMAIL: 'sender@example.com' },
    timeoutMs: 5,
    fetchImpl: (_url, options) => new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))),
  });
  await assert.rejects(() => timeoutProvider.send({ to: 'party@example.com', subject: 's', text: 'b' }), /Brevo request timed out/);
});

test('proposal email dry-run performs zero Brevo requests', async (t) => {
  const pdfPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vhe-email-')), 'proposal.pdf');
  fs.writeFileSync(pdfPath, 'pdf');
  const previous = { dryRun: process.env.PROPOSAL_EMAIL_DRY_RUN, provider: process.env.EMAIL_PROVIDER, pdf: process.env.PROPOSAL_PDF_PATH };
  t.after(() => {
    for (const [key, value] of [['PROPOSAL_EMAIL_DRY_RUN', previous.dryRun], ['EMAIL_PROVIDER', previous.provider], ['PROPOSAL_PDF_PATH', previous.pdf]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    fs.rmSync(path.dirname(pdfPath), { recursive: true, force: true });
  });
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'true';
  process.env.EMAIL_PROVIDER = 'brevo';
  process.env.PROPOSAL_PDF_PATH = pdfPath;
  let requests = 0;
  const result = await sendProposalEmail({ party: { email: 'party@example.com', companyName: 'Party' }, providerOptions: { fetchImpl: async () => { requests += 1; } } });
  assert.equal(result.provider, 'brevo');
  assert.equal(requests, 0);
});

test('Brevo configuration and approved PDF are validated before sending', async (t) => {
  const previous = { dryRun: process.env.PROPOSAL_EMAIL_DRY_RUN, provider: process.env.EMAIL_PROVIDER, pdf: process.env.PROPOSAL_PDF_PATH };
  t.after(() => {
    for (const [key, value] of [['PROPOSAL_EMAIL_DRY_RUN', previous.dryRun], ['EMAIL_PROVIDER', previous.provider], ['PROPOSAL_PDF_PATH', previous.pdf]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'false';
  process.env.EMAIL_PROVIDER = 'brevo';
  process.env.PROPOSAL_PDF_PATH = path.join(os.tmpdir(), 'vhe-missing-approved-proposal.pdf');
  await assert.rejects(() => sendProposalEmail({ party: { email: 'party@example.com', companyName: 'Party' } }), /Approved proposal PDF is unavailable/);

  const pdfPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vhe-email-')), 'proposal.pdf');
  fs.writeFileSync(pdfPath, 'pdf');
  process.env.PROPOSAL_PDF_PATH = pdfPath;
  await assert.rejects(() => sendProposalEmail({ party: { email: 'party@example.com', companyName: 'Party' } }), /BREVO_API_KEY is not configured/);
  fs.rmSync(path.dirname(pdfPath), { recursive: true, force: true });
});
