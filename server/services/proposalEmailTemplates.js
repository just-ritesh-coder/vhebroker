const FIRST_TIME_SUBJECT = 'Transport Services Introduction - Veer Hanuman Express';
const DAILY_SUBJECT = 'Reliable Pan-India Full Truck Load (FTL) Transport Services - Veer Hanuman Express (Bhiwandi)';

function safeLabel(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function emailHtml(content) {
  return `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#263445;font-size:14px;line-height:1.55;margin:0;padding:16px">${content}</body></html>`;
}

function buildFirstTimeEmail(party = {}) {
  const contact = safeLabel(party.contactPerson);
  const companyName = safeLabel(party.companyName);
  const greeting = `Dear ${contact || "Sir / Ma'am"},`;
  const paragraphs = [
    greeting,
    'Greetings from Veer Hanuman Express.',
    'We are a Bhiwandi-based transport company providing Full Truck Load (FTL) services from Mumbai/Bhiwandi to destinations across India.',
    `I am reaching out to introduce our company to ${companyName || 'your organization'} and explore the possibility of supporting your regular or spot transport requirements.`,
    'We can arrange closed containers, open body trucks and trailers based on route and load requirements. Our team focuses on timely vehicle placement, regular transit updates and prompt POD support.',
    'I have attached our Company Profile and KYC documents for your reference and vendor registration.',
    'If you have any current or upcoming dispatch requirement, please share the route and vehicle requirement. We will be happy to provide our best available freight quote.',
    'Regards,\nLalit Mantri\nVeer Hanuman Express\nMobile / WhatsApp: +91 90579 50497\nEmail: info@veerhanumanexpress.in\nWebsite: www.veerhanumanexpress.in',
  ];
  const text = paragraphs.join('\n\n');
  const html = `<!doctype html><html><body>${paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`).join('')}</body></html>`;
  return { emailFormat: 'first_time', subject: FIRST_TIME_SUBJECT, text, html };
}

function buildDailyEmail() {
  const text = [
    "Dear Sir / Ma'am,",
    '',
    'Greetings from Veer Hanuman Express!',
    '',
    'We are a trusted and fast-growing transport and logistics service provider based in Bhiwandi, Maharashtra, specializing in Full Truck Load (FTL) movement across all 29 states of India. Whether you are dispatching industrial goods, pharma, FMCG, chemicals, or commercial cargo, we ensure safe, on-time, and hassle-free delivery right to your consignee\'s doorstep.',
    '',
    'Why Partner with Veer Hanuman Express?',
    '',
    '- Pan-India Daily Service: Direct FTL placement from Bhiwandi & Mumbai MMR to all major industrial hubs and cities across India.',
    '- Complete Fleet Availability: All vehicle sizes available on immediate demand - including 14ft, 17ft, 19ft, 20ft, 22ft, 24ft, and 32ft (SXL/MXL) Closed Containers, Open Body Trucks, and Trailers.',
    '- 100% Safety & Live Tracking: GPS-enabled vehicles with regular transit updates and dedicated 24/7 customer support.',
    '- Transparent & Competitive Rates: Best market freight rates with zero hidden charges and prompt POD (Proof of Delivery) submission.',
    '- Complete Compliance: GST-registered firm with all statutory documentation ready for smooth vendor registration.',
    '',
    'We would love the opportunity to handle your upcoming dispatches and prove our service quality. Please share your regular routes or current load inquiries so we can send you our most competitive freight quotation right away.',
    '',
    'Looking forward to a long-term business association with your esteemed organization.',
    '',
    'Warm Regards,',
    '',
    'Lalit Mantri',
    'Veer Hanuman Express',
    'Head Office: Asthavinayak Residency, Wing C-2, Flat No. 103, Purna Village, Bhiwandi, Dist. Thane - 421302',
    'Call / WhatsApp: 9057950497 | 9028224702 | 8421514702 | 7517610497',
    'Email: veerhanumanexpress@gmail.com',
    'Website: www.veerhanumanexpress.in',
  ].join('\n');
  const html = emailHtml([
    `<p>Dear Sir / Ma'am,</p>`,
    '<p>Greetings from Veer Hanuman Express!</p>',
    '<p>We are a trusted and fast-growing transport and logistics service provider based in Bhiwandi, Maharashtra, specializing in Full Truck Load (FTL) movement across all 29 states of India. Whether you are dispatching industrial goods, pharma, FMCG, chemicals, or commercial cargo, we ensure safe, on-time, and hassle-free delivery right to your consignee\'s doorstep.</p>',
    '<h3>Why Partner with Veer Hanuman Express?</h3>',
    '<ul><li>Pan-India Daily Service: Direct FTL placement from Bhiwandi &amp; Mumbai MMR to all major industrial hubs and cities across India.</li>',
    '<li>Complete Fleet Availability: All vehicle sizes available on immediate demand - including 14ft, 17ft, 19ft, 20ft, 22ft, 24ft, and 32ft (SXL/MXL) Closed Containers, Open Body Trucks, and Trailers.</li>',
    '<li>100% Safety &amp; Live Tracking: GPS-enabled vehicles with regular transit updates and dedicated 24/7 customer support.</li>',
    '<li>Transparent &amp; Competitive Rates: Best market freight rates with zero hidden charges and prompt POD (Proof of Delivery) submission.</li>',
    '<li>Complete Compliance: GST-registered firm with all statutory documentation ready for smooth vendor registration.</li></ul>',
    '<p>We would love the opportunity to handle your upcoming dispatches and prove our service quality. Please share your regular routes or current load inquiries so we can send you our most competitive freight quotation right away.</p>',
    '<p>Looking forward to a long-term business association with your esteemed organization.</p>',
    '<p>Warm Regards,<br>Lalit Mantri<br>Veer Hanuman Express<br>Head Office: Asthavinayak Residency, Wing C-2, Flat No. 103, Purna Village, Bhiwandi, Dist. Thane - 421302<br>Call / WhatsApp: 9057950497 | 9028224702 | 8421514702 | 7517610497<br>Email: <a href="mailto:veerhanumanexpress@gmail.com">veerhanumanexpress@gmail.com</a><br>Website: <a href="https://www.veerhanumanexpress.in">www.veerhanumanexpress.in</a></p>',
  ].join(''));
  return { emailFormat: 'daily', subject: DAILY_SUBJECT, text, html };
}

function buildProposalEmail(emailFormat, party) {
  if (emailFormat === 'first_time') return buildFirstTimeEmail(party);
  if (emailFormat === 'daily') return buildDailyEmail();
  throw Object.assign(new Error('Email format must be first_time or daily'), { code: 'INVALID_EMAIL_FORMAT' });
}

module.exports = { FIRST_TIME_SUBJECT, DAILY_SUBJECT, buildProposalEmail, buildFirstTimeEmail, buildDailyEmail };
