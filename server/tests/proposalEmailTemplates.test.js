const test = require('node:test');
const assert = require('node:assert/strict');
const { FIRST_TIME_SUBJECT, DAILY_SUBJECT, buildProposalEmail } = require('../services/proposalEmailTemplates');

test('first-time email personalizes greeting and company safely without unresolved placeholders', () => {
  const email = buildProposalEmail('first_time', { contactPerson: 'Asha <Admin>', companyName: 'ABC & Sons' });
  assert.equal(email.subject, FIRST_TIME_SUBJECT);
  assert.equal(email.emailFormat, 'first_time');
  assert.match(email.text, /^Dear Asha <Admin>,/);
  assert.match(email.text, /associate with ABC & Sons as a trusted transport vendor/);
  assert.match(email.html, /Dear Asha &lt;Admin&gt;/);
  assert.match(email.html, /associate with ABC &amp; Sons/);
  assert.match(email.text, /GST Certificate, Udyam MSME, PAN Card, and Cancelled Cheque/);
  assert.match(email.text, /Lalit Mantri/);
  assert.match(email.html, /<ul>[\s\S]*<li>Complete Fleet Availability:<ul>/);
  assert.doesNotMatch(`${email.text}\n${email.html}`, /\[(?:Client|Company|Contact)[^\]]*\]|undefined|null/);
});

test('first-time email uses a safe greeting and organization fallback when Party values are missing', () => {
  const email = buildProposalEmail('first_time', {});
  assert.match(email.text, /^Dear Sir \/ Ma'am,/);
  assert.match(email.text, /associate with your organization as a trusted transport vendor/);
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
