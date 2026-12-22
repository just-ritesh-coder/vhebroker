const test = require('node:test');
const assert = require('node:assert/strict');
const { FIRST_TIME_SUBJECT, DAILY_SUBJECT, buildProposalEmail } = require('../services/proposalEmailTemplates');

const OLD_GMAIL = 'veerhanumanexpress@gmail.com';
const CONTACT_EMAIL = 'info@veerhanumanexpress.in';

function assertNoUnresolvedValues(email) {
  assert.doesNotMatch(`${email.subject}\n${email.text}\n${email.html}`, /\[(?:Client|Company|Contact)[^\]]*\]|undefined|null/);
  assert.doesNotMatch(`${email.text}\n${email.html}`, new RegExp(OLD_GMAIL, 'i'));
}

function expectedText(greeting, paragraphs) {
  return [greeting, ...paragraphs].join('\n\n');
}

test('Format 1 uses the exact approved subject, personalized wording, and clean HTML/text', () => {
  const email = buildProposalEmail('first_time', { contactPerson: 'Asha <Admin>', companyName: 'ABC & Sons' });
  assert.equal(FIRST_TIME_SUBJECT, 'Reliable Pan-India Transport & Logistics Partner | Veer Hanuman Express (Bhiwandi)');
  assert.equal(email.subject, FIRST_TIME_SUBJECT);
  assert.equal(email.emailFormat, 'first_time');
  assert.equal(email.text, expectedText('Dear Asha <Admin>,', [
    'Greetings from Veer Hanuman Express!',
    'We are a Bhiwandi-based road transport and logistics company (GSTIN: 27GQUPM6824E1Z8), providing Full Truck Load (FTL) and commercial transport services across India. We would be pleased to associate with ABC & Sons as a trusted transport partner for your regular and spot dispatch requirements.',
    'Why Partner With Veer Hanuman Express?\n\n- Pan-India Reach: Vehicle placement from Bhiwandi & Mumbai to major industrial hubs across South, North, West, and East India.\n\n- Complete Fleet Availability:\n\n- Closed Containers: 20 ft, 24 ft, 32 ft (Single & Multi-Axle), and 40 ft (Single & Multi-Axle)\n\n- Open Body Trucks: 9 Ton to 30 Ton capacity (14 ft to 24 ft)\n\n- Trailers: 40 ft High-Bed, Semi-Bed, and Low-Bed trailers for heavy machinery and ODC movements\n\n- Reliable Vehicle Placement & Transit Support: Timely vehicle placement, safe transit coordination, regular updates, and prompt Proof of Delivery (POD) support.\n\n- Competitive Freight Rates: Transparent and competitive pricing for spot dispatches as well as regular transport requirements.',
    'Please find attached our Company Profile and KYC Documents for your review and vendor registration. The KYC document includes our GST Certificate, Udyam MSME Certificate, PAN Card, and Cancelled Cheque.',
    'Kindly share your upcoming dispatch requirements or regular route list so we can provide our best available freight quotation.',
    'We look forward to the opportunity to work with ABC & Sons and build a long-term business relationship.',
    'Warm Regards,\nLalit Mantri\nVeer Hanuman Express\nGSTIN: 27GQUPM6824E1Z8\nMobile / WhatsApp: +91 90579 50497 / +91 90282 24702 / +91 84215 14702 / +91 75176 10497\nEmail: info@veerhanumanexpress.in\nWebsite: www.veerhanumanexpress.in\nHead Office: Ashtavinayak Residency, Wing C-2, Flat 103, Purna Village, Bhiwandi, Thane, Maharashtra - 421302',
  ]));
  assert.match(email.text, /^Dear Asha <Admin>,/);
  assert.match(email.text, /associate with ABC & Sons as a trusted transport partner/);
  assert.match(email.text, /work with ABC & Sons and build a long-term business relationship/);
  assert.match(email.text, /GSTIN: 27GQUPM6824E1Z8/);
  assert.match(email.text, /Mobile \/ WhatsApp: \+91 90579 50497 \/ \+91 90282 24702 \/ \+91 84215 14702 \/ \+91 75176 10497/);
  assert.match(email.text, new RegExp(CONTACT_EMAIL.replace('.', '\\.')));
  assert.match(email.text, /Head Office: Ashtavinayak Residency, Wing C-2, Flat 103, Purna Village, Bhiwandi, Thane, Maharashtra - 421302/);
  assert.match(email.text, /Closed Containers: 20 ft, 24 ft, 32 ft \(Single & Multi-Axle\), and 40 ft \(Single & Multi-Axle\)/);
  assert.match(email.text, /The KYC document includes our GST Certificate, Udyam MSME Certificate, PAN Card, and Cancelled Cheque\./);
  assert.match(email.html, /Dear Asha &lt;Admin&gt;/);
  assert.match(email.html, /associate with ABC &amp; Sons/);
  assert.match(email.html, /<h3>Why Partner With Veer Hanuman Express\?<\/h3>/);
  assert.match(email.html, /<ul><li>/);
  assert.doesNotMatch(email.html, /<img|<button|tracking|background-color|https?:\/\/[^" ]*(?:track|pixel)/i);
  assertNoUnresolvedValues(email);
});

test('Format 1 falls back to Sir / Ma\'am and your organization', () => {
  const email = buildProposalEmail('first_time', {});
  assert.match(email.text, /^Dear Sir \/ Ma'am,/);
  assert.match(email.text, /associate with your organization as a trusted transport partner/);
  assert.match(email.text, /work with your organization and build a long-term business relationship/);
  assertNoUnresolvedValues(email);
});

test('Daily uses the exact approved subject and body with Party contact personalization', () => {
  const email = buildProposalEmail('daily', { companyName: 'Private Party', contactPerson: 'Ravi' });
  assert.equal(DAILY_SUBJECT, 'Pan-India FTL Transport Services | Veer Hanuman Express');
  assert.equal(email.subject, DAILY_SUBJECT);
  assert.equal(email.emailFormat, 'daily');
  assert.equal(email.text, expectedText('Dear Ravi,', [
    'Greetings from Veer Hanuman Express!',
    'We are a Bhiwandi-based road transport and logistics company providing Full Truck Load (FTL) and commercial transport services across India. We support businesses with regular as well as spot vehicle requirements from Bhiwandi, Mumbai and surrounding industrial areas to destinations across the country.',
    'Our Transport Services\n\n- Pan-India FTL Service: Vehicle placement from Bhiwandi & Mumbai to major industrial hubs across South, North, West, and East India.\n\n- Complete Fleet Availability:\n\n- Closed Containers: 14 ft, 17 ft, 19 ft, 20 ft, 22 ft, 24 ft and 32 ft (SXL/MXL)\n\n- Open Body Trucks for different load capacities\n\n- Trailers for heavy machinery and specialized cargo movements\n\n- Reliable Transport Support: Timely vehicle placement, safe transit coordination, regular transit updates, and prompt Proof of Delivery (POD) support.\n\n- Competitive Freight Rates: Transparent and competitive freight quotations based on your route, vehicle type and load requirement.',
    'If you have any current or upcoming dispatch requirement, kindly share the loading location, destination, vehicle type and approximate weight. We will check availability and provide our best available freight quotation.',
    'Please find our Company Profile attached for your reference.',
    'We look forward to supporting your regular and spot transport requirements and building a long-term business association with your organization.',
    'Warm Regards,\nLalit Mantri\nVeer Hanuman Express\nHead Office: Asthavinayak Residency, Wing C-2, Flat No. 103, Purna Village, Bhiwandi, Dist. Thane - 421302\nCall / WhatsApp: 9057950497 | 9028224702 | 8421514702 | 7517610497\nEmail: info@veerhanumanexpress.in\nWebsite: www.veerhanumanexpress.in',
  ]));
  assert.match(email.text, /^Dear Ravi,/);
  assert.match(email.text, /from Bhiwandi, Mumbai and surrounding industrial areas to destinations across the country\./);
  assert.match(email.text, /Pan-India FTL Service:/);
  assert.match(email.text, /Please find our Company Profile attached for your reference\./);
  assert.match(email.text, /Asthavinayak Residency, Wing C-2, Flat No\. 103, Purna Village, Bhiwandi, Dist\. Thane - 421302/);
  assert.match(email.text, /Call \/ WhatsApp: 9057950497 \| 9028224702 \| 8421514702 \| 7517610497/);
  assert.match(email.text, new RegExp(CONTACT_EMAIL.replace('.', '\\.')));
  assert.doesNotMatch(email.text, /Private Party/);
  assert.match(email.html, /Dear Ravi,/);
  assert.match(email.html, /<h3>Our Transport Services<\/h3>/);
  assert.match(email.html, /<ul><li>/);
  assert.match(email.html, /Email: info@veerhanumanexpress\.in/);
  assert.doesNotMatch(email.html, /<img|<button|tracking|background-color|https?:\/\/[^" ]*(?:track|pixel)/i);
  assertNoUnresolvedValues(email);
});

test('Daily falls back to Sir / Ma\'am when Party contact is missing', () => {
  const email = buildProposalEmail('daily', { companyName: 'A company' });
  assert.match(email.text, /^Dear Sir \/ Ma'am,/);
  assertNoUnresolvedValues(email);
});

test('unknown email format is rejected', () => {
  assert.throws(() => buildProposalEmail('unknown', {}), (error) => error.code === 'INVALID_EMAIL_FORMAT');
});
