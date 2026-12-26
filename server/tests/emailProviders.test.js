const test = require('node:test');
const assert = require('node:assert/strict');
const { createBrevoProvider, createEmailProvider } = require('../services/emailProviders');
const nodemailer = require('nodemailer');
const { createSmtpProvider } = require('../services/emailProviders');
const { sanitizeEmailError } = require('../services/proposalEmailService');

test('Brevo provider posts normalized transactional payload with base64 attachment', async () => {
  let request;
  const provider = createBrevoProvider({
    env: { BREVO_API_KEY: 'server-only-key', BREVO_SENDER_EMAIL: 'sender@example.com', BREVO_SENDER_NAME: 'VHE' },
    fetchImpl: async (...args) => {
      request = args;
      return { ok: true, status: 201, async json() { return { messageId: '<brevo-message-id>' }; } };
    },
  });
  const result = await provider.send({ to: 'party@example.com', subject: 'Approved subject', text: 'Approved body', html: '<p>Approved body</p>', attachments: [{ filename: 'proposal.pdf', content: Buffer.from('pdf-bytes').toString('base64') }] });
  assert.deepEqual(result, { success: true, provider: 'brevo', messageId: '<brevo-message-id>' });
  assert.equal(request[0], 'https://api.brevo.com/v3/smtp/email');
  assert.equal(request[1].method, 'POST');
  assert.equal(request[1].headers['api-key'], 'server-only-key');
  const body = JSON.parse(request[1].body);
  assert.deepEqual(body.sender, { email: 'sender@example.com', name: 'VHE' });
  assert.deepEqual(body.to, [{ email: 'party@example.com' }]);
  assert.equal(body.subject, 'Approved subject');
  assert.equal(body.textContent, 'Approved body');
  assert.equal(body.htmlContent, '<p>Approved body</p>');
  assert.equal(body.attachment[0].content, Buffer.from('pdf-bytes').toString('base64'));
});

test('Brevo provider sends one message to every normalized recipient', async () => {
  let requestBody;
  const provider = createBrevoProvider({
    env: { BREVO_API_KEY: 'server-only-key', BREVO_SENDER_EMAIL: 'sender@example.com' },
    fetchImpl: async (_url, options) => { requestBody = JSON.parse(options.body); return { ok: true, status: 201, async json() { return { messageId: 'multi-id' }; } }; },
  });
  await provider.send({ to: [' Second@Example.com ', 'primary@example.com', 'second@example.com'], subject: 's', text: 'b', html: '<p>b</p>' });
  assert.deepEqual(requestBody.to, [{ email: 'second@example.com' }, { email: 'primary@example.com' }]);
});

test('provider selection remains explicit and SMTP is still selectable', () => {
  assert.throws(() => createEmailProvider({ env: { EMAIL_PROVIDER: 'unknown' } }), /EMAIL_PROVIDER must be brevo or smtp/);
  assert.throws(() => createEmailProvider({ env: { EMAIL_PROVIDER: 'smtp' } }), /SMTP_HOST is not configured/);
});

test('Brevo sender identity remains environment-configured for the authenticated production domain', async () => {
  let sender;
  const provider = createBrevoProvider({
    env: { BREVO_API_KEY: 'test-only-key', BREVO_SENDER_EMAIL: 'info@veerhanumanexpress.in', BREVO_SENDER_NAME: 'Veer Hanuman Express' },
    fetchImpl: async (_url, options) => {
      sender = JSON.parse(options.body).sender;
      return { ok: true, status: 201, async json() { return { messageId: 'sender-test-id' }; } };
    },
  });
  await provider.send({ to: 'party@example.com', subject: 'Test', text: 'Test', html: '<p>Test</p>' });
  assert.deepEqual(sender, { email: 'info@veerhanumanexpress.in', name: 'Veer Hanuman Express' });
});

test('SMTP provider remains structurally usable and receives decoded PDF bytes', async (t) => {
  let mail;
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async (value) => { mail = value; return { messageId: 'smtp-id' }; } }));
  const provider = createSmtpProvider({ env: { SMTP_HOST: 'smtp.example.com', SMTP_PORT: '587', SMTP_USER: 'user', SMTP_PASSWORD: 'password', SMTP_FROM: 'sender@example.com' } });
  const result = await provider.send({ to: ['party@example.com', 'copy@example.com'], subject: 's', text: 'b', html: '<p>b</p>', attachments: [{ filename: 'proposal.pdf', content: Buffer.from('pdf').toString('base64') }] });
  assert.deepEqual(result, { success: true, provider: 'smtp', messageId: 'smtp-id' });
  assert.equal(mail.attachments[0].content.toString(), 'pdf');
  assert.equal(mail.html, '<p>b</p>');
  assert.deepEqual(mail.to, ['party@example.com', 'copy@example.com']);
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
