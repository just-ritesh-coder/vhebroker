const nodemailer = require('nodemailer');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeRecipients(value) {
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values.map((recipient) => String(recipient || '').trim().toLowerCase()).filter(Boolean))];
}

function required(env, name) {
  const value = env[name];
  if (!value || !String(value).trim()) {
    throw Object.assign(new Error(`${name} is not configured`), { code: `MISSING_${name}` });
  }
  return String(value).trim();
}

function createSmtpProvider({ env = process.env } = {}) {
  const port = Number(env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: required(env, 'SMTP_HOST'),
    port,
    secure: env.SMTP_SECURE === 'true' || port === 465,
    auth: { user: required(env, 'SMTP_USER'), pass: required(env, 'SMTP_PASSWORD') },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  const from = required(env, 'SMTP_FROM');
  return {
    name: 'smtp',
    async send({ to, subject, text, html, headers, attachments }) {
      const smtpAttachments = (attachments || []).map((attachment) => ({
        ...attachment,
        content: Buffer.from(String(attachment.content || ''), 'base64'),
      }));
      const recipients = normalizeRecipients(to);
      if (!recipients.length || recipients.some((recipient) => !EMAIL_RE.test(recipient))) {
        throw Object.assign(new Error('Recipient email is invalid'), { code: 'INVALID_RECIPIENT_EMAIL' });
      }
      const info = await transport.sendMail({ from, to: recipients, subject, text, html, headers, attachments: smtpAttachments });
      return { success: true, provider: 'smtp', messageId: String(info?.messageId || '') };
    },
  };
}

function createBrevoProvider({ env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {}) {
  const apiKey = required(env, 'BREVO_API_KEY');
  const senderEmail = required(env, 'BREVO_SENDER_EMAIL');
  if (!EMAIL_RE.test(senderEmail)) {
    throw Object.assign(new Error('BREVO_SENDER_EMAIL is invalid'), { code: 'INVALID_BREVO_SENDER' });
  }
  if (typeof fetchImpl !== 'function') {
    throw Object.assign(new Error('Brevo HTTP client is unavailable'), { code: 'BREVO_HTTP_UNAVAILABLE' });
  }
  const senderName = String(env.BREVO_SENDER_NAME || 'Veer Hanuman Express').trim();

  return {
    name: 'brevo',
    async send({ to, subject, text, html, headers, attachments }) {
      const recipients = normalizeRecipients(to);
      if (!recipients.length || recipients.some((recipient) => !EMAIL_RE.test(recipient))) {
        throw Object.assign(new Error('Recipient email is invalid'), { code: 'INVALID_RECIPIENT_EMAIL' });
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': apiKey },
          signal: controller.signal,
          body: JSON.stringify({
            sender: { email: senderEmail, name: senderName },
            to: recipients.map((email) => ({ email })),
            subject,
            textContent: text,
            htmlContent: html,
            ...(headers ? { headers } : {}),
            attachment: (attachments || []).map((attachment) => ({ name: attachment.filename, content: attachment.content })),
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          const detail = String(payload?.message || payload?.code || `HTTP ${response.status}`).slice(0, 160);
          throw Object.assign(new Error(`Brevo API request failed: ${detail}`), { code: 'BREVO_HTTP_ERROR', status: response.status });
        }
        const messageId = payload?.messageId || payload?.message_id;
        if (!messageId) throw Object.assign(new Error('Brevo response did not include a message ID'), { code: 'BREVO_MALFORMED_RESPONSE' });
        return { success: true, provider: 'brevo', messageId: String(messageId).slice(0, 300) };
      } catch (error) {
        if (error?.name === 'AbortError') throw Object.assign(new Error('Brevo request timed out'), { code: 'BREVO_TIMEOUT' });
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

function createEmailProvider({ env = process.env, fetchImpl, timeoutMs } = {}) {
  const provider = String(env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase();
  if (provider === 'brevo') return createBrevoProvider({ env, fetchImpl, timeoutMs });
  if (provider === 'smtp') return createSmtpProvider({ env });
  throw Object.assign(new Error('EMAIL_PROVIDER must be brevo or smtp'), { code: 'INVALID_EMAIL_PROVIDER' });
}

module.exports = { createEmailProvider, createBrevoProvider, createSmtpProvider, normalizeRecipients };
