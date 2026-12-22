const test = require('node:test');
const assert = require('node:assert/strict');
const { FIRST_TIME_SUBJECT, DAILY_SUBJECT, buildProposalEmail } = require('../services/proposalEmailTemplates');

test('first-time email uses the approved natural introduction and safe personalization', () => {
  const email = buildProposalEmail('first_time', { contactPerson: 'Asha <Admin>', companyName: 'ABC & Sons' });
  assert.equal(email.subject, 'Transport Services Introduction - Veer Hanuman Express');
  assert.equal(FIRST_TIME_SUBJECT, email.subject);
  assert.equal(email.emailFormat, 'first_time');
  assert.equal(email.text, [
    'Dear Asha <Admin>,',
    '',
    'Greetings from Veer Hanuman Express.',
    '',
    'We are a Bhiwandi-based transport company providing Full Truck Load (FTL) services from Mumbai/Bhiwandi to destinations across India.',
    '',
    'I am reaching out to introduce our company to ABC & Sons and explore the possibility of supporting your regular or spot transport requirements.',
    '',
    'We can arrange closed containers, open body trucks and trailers based on route and load requirements. Our team focuses on timely vehicle placement, regular transit updates and prompt POD support.',
    '',
    'I have attached our Company Profile and KYC documents for your reference and vendor registration.',
    '',
    'If you have any current or upcoming dispatch requirement, please share the route and vehicle requirement. We will be happy to provide our best available freight quote.',
    '',
    'Regards,',
    'Lalit Mantri',
    'Veer Hanuman Express',
    'Mobile / WhatsApp: +91 90579 50497',
    'Email: info@veerhanumanexpress.in',
    'Website: www.veerhanumanexpress.in',
  ].join('\n'));
  assert.match(email.text, /^Dear Asha <Admin>,/);
  assert.match(email.text, /introduce our company to ABC & Sons and explore the possibility/);
  assert.match(email.html, /Dear Asha &lt;Admin&gt;/);
  assert.match(email.html, /introduce our company to ABC &amp; Sons/);
  assert.match(email.text, /Company Profile and KYC documents/);
  assert.match(email.text, /Lalit Mantri/);
  assert.match(email.text, /Mobile \/ WhatsApp: \+91 90579 50497/);
  assert.match(email.text, /Email: info@veerhanumanexpress\.in/);
  assert.match(email.text, /Website: www\.veerhanumanexpress\.in/);
  assert.match(email.html, /^<!doctype html><html><body>/);
  assert.doesNotMatch(email.html, /style=|<img|<button|background-color|<h[1-6]|tracking/i);
  assert.doesNotMatch(email.subject, /[\u{1F300}-\u{1FAFF}]/u);
  assert.doesNotMatch(`${email.text}\n${email.html}`, /\[(?:Client|Company|Contact)[^\]]*\]|undefined|null/);
});

test('first-time email uses a safe greeting and organization fallback when Party values are missing', () => {
  const email = buildProposalEmail('first_time', {});
  assert.match(email.text, /^Dear Sir \/ Ma'am,/);
  assert.match(email.text, /introduce our company to your organization and explore the possibility/);
  assert.equal(email.text, email.text.replace(/\[(?:Client|Company|Contact)[^\]]*\]/g, ''));
  assert.doesNotMatch(`${email.text}\n${email.html}`, /\[(?:Client|Company|Contact)[^\]]*\]|undefined|null/);
});

test('daily email uses the supplied subject/body and does not personalize with Party data', () => {
  const email = buildProposalEmail('daily', { companyName: 'Private Party', contactPerson: 'Private Contact' });
  assert.equal(email.subject, DAILY_SUBJECT);
  assert.equal(email.emailFormat, 'daily');
  assert.match(email.subject, /Services - Veer Hanuman Express/);
  assert.match(email.text, /^Dear Sir \/ Ma'am,/);
  assert.match(email.text, /across all 29 states of India/);
  assert.match(email.text, /Asthavinayak Residency/);
  assert.match(email.html, /<h3>Why Partner with Veer Hanuman Express\?<\/h3>/);
  assert.doesNotMatch(`${email.text}\n${email.html}`, /Private Party|Private Contact/);
});

test('unknown email format is rejected', () => {
  assert.throws(() => buildProposalEmail('unknown', {}), (error) => error.code === 'INVALID_EMAIL_FORMAT');
});
