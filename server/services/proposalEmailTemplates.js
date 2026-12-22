const FIRST_TIME_SUBJECT = 'Reliable Pan-India Transport & Logistics Partner | Veer Hanuman Express (Bhiwandi)';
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
  const association = companyName
    ? `We would be pleased to associate with ${companyName} as a trusted transport vendor for your regular and spot dispatch requirements.`
    : 'We would be pleased to associate with your organization as a trusted transport vendor for your regular and spot dispatch requirements.';
  const text = [
    greeting,
    '',
    'Greetings from Veer Hanuman Express!',
    '',
    `We are a Bhiwandi-based road transport and logistics company (GSTIN: 27GQUPM6824E1Z8) providing daily Full Truck Load (FTL) and commercial transport services across all of India. ${association}`,
    '',
    'Why Partner With Veer Hanuman Express?',
    '',
    '- Pan-India Reach: Direct vehicle placement from Bhiwandi & Mumbai to all major industrial hubs across South, North, West, and East India.',
    '- Complete Fleet Availability:',
    '  - Closed Containers: 20 ft, 24 ft, 32 ft (Single & Multi-Axle), and 40 ft (Single & Multi-Axle).',
    '  - Open Body Trucks: 9 Ton to 30 Ton capacity (14 ft to 24 ft).',
    '  - Trailers: 40 ft High-Bed, Semi-Bed, and Low-Bed trailers for heavy machinery/ODC.',
    '- On-Time Placement & Safe Transit: Zero loading delays, weather-protected handling, live transit updates, and timely Proof of Delivery (POD).',
    '- Competitive Freight Rates: Transparent and market-best pricing for both spot dispatches and long-term contracts.',
    '',
    'Please find attached our Company Profile & Service Proposal PDF for your review. Our complete KYC & statutory documents (GST Certificate, Udyam MSME, PAN Card, and Cancelled Cheque) are attached for vendor registration.',
    '',
    'Kindly share your upcoming dispatch inquiries or route list so we can offer you our best freight quotation. Looking forward to building a long-term business relationship with you.',
    '',
    'Warm regards,',
    '',
    'Lalit Mantri',
    'Veer Hanuman Express',
    'GSTIN: 27GQUPM6824E1Z8',
    'Mobile / WhatsApp: +91 90579 50497 / +91 90282 24702 / +91 84215 14702 / +91 75176 10497',
    'Email: VeerHanumanExpress@gmail.com',
    'Website: www.veerhanumanexpress.in',
    'Head Office: Ashtavinayak Residency, Wing C-2, Flat 103, Purna Village, Bhiwandi, Thane, Maharashtra - 421302',
  ].join('\n');
  const html = emailHtml([
    `<p>${escapeHtml(greeting)}</p>`,
    '<p>Greetings from Veer Hanuman Express!</p>',
    `<p>We are a Bhiwandi-based road transport and logistics company (GSTIN: 27GQUPM6824E1Z8) providing daily Full Truck Load (FTL) and commercial transport services across all of India. ${escapeHtml(association)}</p>`,
    '<h3>Why Partner With Veer Hanuman Express?</h3>',
    '<ul>',
    '<li>Pan-India Reach: Direct vehicle placement from Bhiwandi &amp; Mumbai to all major industrial hubs across South, North, West, and East India.</li>',
    '<li>Complete Fleet Availability:<ul><li>Closed Containers: 20 ft, 24 ft, 32 ft (Single &amp; Multi-Axle), and 40 ft (Single &amp; Multi-Axle).</li><li>Open Body Trucks: 9 Ton to 30 Ton capacity (14 ft to 24 ft).</li><li>Trailers: 40 ft High-Bed, Semi-Bed, and Low-Bed trailers for heavy machinery/ODC.</li></ul></li>',
    '<li>On-Time Placement &amp; Safe Transit: Zero loading delays, weather-protected handling, live transit updates, and timely Proof of Delivery (POD).</li>',
    '<li>Competitive Freight Rates: Transparent and market-best pricing for both spot dispatches and long-term contracts.</li>',
    '</ul>',
    '<p>Please find attached our Company Profile &amp; Service Proposal PDF for your review. Our complete KYC &amp; statutory documents (GST Certificate, Udyam MSME, PAN Card, and Cancelled Cheque) are attached for vendor registration.</p>',
    '<p>Kindly share your upcoming dispatch inquiries or route list so we can offer you our best freight quotation. Looking forward to building a long-term business relationship with you.</p>',
    '<p>Warm regards,<br>Lalit Mantri<br>Veer Hanuman Express<br>GSTIN: 27GQUPM6824E1Z8<br>Mobile / WhatsApp: +91 90579 50497 / +91 90282 24702 / +91 84215 14702 / +91 75176 10497<br>Email: <a href="mailto:VeerHanumanExpress@gmail.com">VeerHanumanExpress@gmail.com</a><br>Website: <a href="https://www.veerhanumanexpress.in">www.veerhanumanexpress.in</a><br>Head Office: Ashtavinayak Residency, Wing C-2, Flat 103, Purna Village, Bhiwandi, Thane, Maharashtra - 421302</p>',
  ].join(''));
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
