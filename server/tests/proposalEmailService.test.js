const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const fs = require('node:fs/promises');
const { EMAIL_FORMAT_ATTACHMENT_KEYS, resolveEmailAttachments, sendProposalEmail, sanitizeEmailError } = require('../services/proposalEmailService');

const previousEnvironment = () => ({ dryRun: process.env.PROPOSAL_EMAIL_DRY_RUN, provider: process.env.EMAIL_PROVIDER });
const restoreEnvironment = (t, previous) => t.after(() => {
  if (previous.dryRun === undefined) delete process.env.PROPOSAL_EMAIL_DRY_RUN; else process.env.PROPOSAL_EMAIL_DRY_RUN = previous.dryRun;
  if (previous.provider === undefined) delete process.env.EMAIL_PROVIDER; else process.env.EMAIL_PROVIDER = previous.provider;
});

test('Format 1 resolves exactly Company Profile and combined KYC Documents with safe names and MIME types', async () => {
  const attachments = await resolveEmailAttachments('first_time');
  assert.deepEqual(attachments.map(({ filename, contentType }) => ({ filename, contentType })), [
    { filename: 'Veer Hanuman Express - Company Profile.pdf', contentType: 'application/pdf' },
    { filename: 'Veer Hanuman Express - KYC Documents.pdf', contentType: 'application/pdf' },
  ]);
  assert.deepEqual(EMAIL_FORMAT_ATTACHMENT_KEYS.first_time, ['companyProfile', 'kycDocuments']);
  assert.ok(attachments.every((attachment) => /^[A-Za-z0-9 -]+\.pdf$/.test(attachment.filename) && attachment.content.length > 0));
  assert.deepEqual(Buffer.from(attachments[1].content, 'base64').subarray(0, 5).toString(), '%PDF-');
  assert.doesNotMatch(JSON.stringify(attachments.map(({ filename }) => filename)), /GST-Certificate|Udyam-Certificate|PAN-Card|Cancelled-Cheque/);
});

test('Format 2 resolves only the static Company Profile', async () => {
  const attachments = await resolveEmailAttachments('daily');
  assert.deepEqual(attachments.map(({ filename, contentType }) => ({ filename, contentType })), [
    { filename: 'Veer-Hanuman-Express-Company-Profile.pdf', contentType: 'application/pdf' },
  ]);
  assert.deepEqual(EMAIL_FORMAT_ATTACHMENT_KEYS.daily, ['companyProfile']);
});

test('unknown format and missing required assets fail without exposing filesystem paths', async (t) => {
  const previous = previousEnvironment(); restoreEnvironment(t, previous);
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'false'; process.env.EMAIL_PROVIDER = 'brevo';
  await assert.rejects(() => resolveEmailAttachments('../private'), (error) => error.code === 'INVALID_EMAIL_FORMAT');
  t.mock.method(fs, 'access', async (filePath) => {
    if (String(filePath).endsWith('kyc-documents.pdf')) throw Object.assign(new Error('secret path leaked'), { code: 'ENOENT' });
  });
  await assert.rejects(() => resolveEmailAttachments('first_time'), (error) => {
    assert.equal(error.code, 'EMAIL_ATTACHMENT_UNAVAILABLE');
    assert.doesNotMatch(sanitizeEmailError(error), /secret path leaked|[A-Z]:\\/);
    return true;
  });
  let providerRequests = 0;
  await assert.rejects(() => sendProposalEmail({ emailFormat: 'first_time', party: { email: 'party@example.com' }, providerOptions: { env: { EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'mock-key', BREVO_SENDER_EMAIL: 'sender@example.com' }, fetchImpl: async () => { providerRequests += 1; } } }), (error) => error.code === 'EMAIL_ATTACHMENT_UNAVAILABLE');
  assert.equal(providerRequests, 0);
});

test('daily dry-run validates the selected static attachment and performs no provider request', async (t) => {
  const previous = previousEnvironment(); restoreEnvironment(t, previous);
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'true'; process.env.EMAIL_PROVIDER = 'brevo';
  let requests = 0;
  const result = await sendProposalEmail({ emailFormat: 'daily', party: { email: 'party@example.com', companyName: 'Test Co' }, providerOptions: { fetchImpl: async () => { requests += 1; } } });
  assert.equal(result.emailFormat, 'daily');
  assert.equal(result.attachmentCount, 1);
  assert.equal(requests, 0);
});

test('proposal sending passes every party email to the backend provider', async (t) => {
  const previous = previousEnvironment(); restoreEnvironment(t, previous);
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'false'; process.env.EMAIL_PROVIDER = 'brevo';
  let requestBody;
  await sendProposalEmail({
    emailFormat: 'daily',
    party: { email: 'primary@example.com', emails: [' Primary@Example.com ', 'secondary@example.com'] },
    providerOptions: {
      env: { EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'mock-key', BREVO_SENDER_EMAIL: 'sender@example.com' },
      fetchImpl: async (_url, options) => { requestBody = JSON.parse(options.body); return { ok: true, status: 201, async json() { return { messageId: 'multi-recipient' }; } }; },
    },
  });
  assert.deepEqual(requestBody.to, [{ email: 'primary@example.com' }, { email: 'secondary@example.com' }]);
});

test('manual formats use only their fixed allow-listed assets and preserve static PDFs across Party personalization', async (t) => {
  const previous = previousEnvironment(); restoreEnvironment(t, previous);
  process.env.PROPOSAL_EMAIL_DRY_RUN = 'false'; process.env.EMAIL_PROVIDER = 'brevo';
  let requestBody;
  await sendProposalEmail({
    emailFormat: 'first_time', party: { email: 'party@example.com', contactPerson: 'Test Contact', companyName: 'Test Co' },
    providerOptions: { env: { EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'mock-key', BREVO_SENDER_EMAIL: 'sender@example.com' }, fetchImpl: async (_url, options) => { requestBody = JSON.parse(options.body); return { ok: true, status: 201, async json() { return { messageId: 'mock-id' }; } }; } },
  });
  assert.equal(requestBody.attachment.length, 2);
  assert.equal(requestBody.attachment[0].name, 'Veer Hanuman Express - Company Profile.pdf');
  assert.equal(requestBody.attachment[1].name, 'Veer Hanuman Express - KYC Documents.pdf');
  assert.deepEqual(requestBody.attachment.map(({ name }) => name), [
    'Veer Hanuman Express - Company Profile.pdf',
    'Veer Hanuman Express - KYC Documents.pdf',
  ]);
  assert.equal(requestBody.htmlContent.includes('Test Co'), true);
  assert.equal(requestBody.textContent.includes('Test Co'), true);
  const firstTimeAttachments = requestBody.attachment.map(({ name, content }) => ({ name, content }));
  await sendProposalEmail({
    emailFormat: 'first_time', party: { email: 'party2@example.com', contactPerson: 'Other Contact', companyName: 'Other Organization' },
    providerOptions: { env: { EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'mock-key', BREVO_SENDER_EMAIL: 'sender@example.com' }, fetchImpl: async (_url, options) => { requestBody = JSON.parse(options.body); return { ok: true, status: 201, async json() { return { messageId: 'mock-id-2' }; } }; } },
  });
  assert.deepEqual(requestBody.attachment, firstTimeAttachments);
  await sendProposalEmail({
    emailFormat: 'daily', party: { email: 'party@example.com', companyName: 'Test Co' },
    providerOptions: { env: { EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'mock-key', BREVO_SENDER_EMAIL: 'sender@example.com' }, fetchImpl: async (_url, options) => { requestBody = JSON.parse(options.body); return { ok: true, status: 201, async json() { return { messageId: 'mock-daily' }; } }; } },
  });
  assert.equal(requestBody.attachment.length, 1);
  assert.equal(requestBody.attachment[0].name, 'Veer-Hanuman-Express-Company-Profile.pdf');
  const serviceSource = readFileSync(require.resolve('../services/proposalEmailService'), 'utf8');
  assert.doesNotMatch(serviceSource, /personalizeProposalPdf|PROPOSAL_PDF_PATH|mkdtemp|tmpdir/);
  const staticProfile = (await resolveEmailAttachments('daily'))[0];
  const originalBytes = await fs.readFile(require('../utils/emailAttachmentAssets').resolveEmailAttachmentAsset('companyProfile').path);
  assert.deepEqual(Buffer.from(staticProfile.content, 'base64'), originalBytes);
});
