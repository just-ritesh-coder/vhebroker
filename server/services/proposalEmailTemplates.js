const FIRST_TIME_SUBJECT = 'Reliable Pan-India Transport & Logistics Partner | Veer Hanuman Express (Bhiwandi)';
const DAILY_SUBJECT = 'Pan-India FTL Transport Services | Veer Hanuman Express';

function safeLabel(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function emailHtml(content) {
  return `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#263445;font-size:14px;line-height:1.55;margin:0;padding:16px">${content}</body></html>`;
}

function renderEmail({ paragraphs }) {
  const text = paragraphs.flatMap((item) => {
    if (item.type === 'list') return [item.heading, ...item.items.map((entry) => `- ${entry}`)];
    return [item.text];
  }).join('\n\n');
  const html = emailHtml(paragraphs.map((item) => {
    if (item.type === 'list') return `<h3>${escapeHtml(item.heading)}</h3><ul>${item.items.map((entry) => `<li>${escapeHtml(entry)}</li>`).join('')}</ul>`;
    return `<p>${escapeHtml(item.text).replace(/\n/g, '<br>')}</p>`;
  }).join(''));
  return { text, html };
}

function buildFirstTimeEmail(party = {}) {
  const contact = safeLabel(party.contactPerson);
  const companyName = safeLabel(party.companyName);
  const company = companyName || 'your organization';
  const paragraphs = [
    { text: `Dear ${contact || "Sir / Ma'am"},` },
    { text: 'Greetings from Veer Hanuman Express!' },
    { text: 'We are a Bhiwandi-based road transport and logistics company (GSTIN: 27GQUPM6824E1Z8), providing Full Truck Load (FTL) and commercial transport services across India. We would be pleased to associate with ' + company + ' as a trusted transport partner for your regular and spot dispatch requirements.' },
    { type: 'list', heading: 'Why Partner With Veer Hanuman Express?', items: [
      'Pan-India Reach: Vehicle placement from Bhiwandi & Mumbai to major industrial hubs across South, North, West, and East India.',
      'Complete Fleet Availability:',
      'Closed Containers: 20 ft, 24 ft, 32 ft (Single & Multi-Axle), and 40 ft (Single & Multi-Axle)',
      'Open Body Trucks: 9 Ton to 30 Ton capacity (14 ft to 24 ft)',
      'Trailers: 40 ft High-Bed, Semi-Bed, and Low-Bed trailers for heavy machinery and ODC movements',
      'Reliable Vehicle Placement & Transit Support: Timely vehicle placement, safe transit coordination, regular updates, and prompt Proof of Delivery (POD) support.',
      'Competitive Freight Rates: Transparent and competitive pricing for spot dispatches as well as regular transport requirements.',
    ] },
    { text: 'Please find attached our Company Profile and KYC Documents for your review and vendor registration. The KYC document includes our GST Certificate, Udyam MSME Certificate, PAN Card, and Cancelled Cheque.' },
    { text: 'Kindly share your upcoming dispatch requirements or regular route list so we can provide our best available freight quotation.' },
    { text: `We look forward to the opportunity to work with ${company} and build a long-term business relationship.` },
    { text: 'Warm Regards,\nLalit Mantri\nVeer Hanuman Express\nGSTIN: 27GQUPM6824E1Z8\nMobile / WhatsApp: +91 90579 50497 / +91 90282 24702 / +91 84215 14702 / +91 75176 10497\nEmail: info@veerhanumanexpress.in\nWebsite: www.veerhanumanexpress.in\nHead Office: Ashtavinayak Residency, Wing C-2, Flat 103, Purna Village, Bhiwandi, Thane, Maharashtra - 421302' },
  ];
  const rendered = renderEmail({ paragraphs });
  return { emailFormat: 'first_time', subject: FIRST_TIME_SUBJECT, ...rendered };
}

function buildDailyEmail(party = {}) {
  const contact = safeLabel(party.contactPerson);
  const paragraphs = [
    { text: `Dear ${contact || "Sir / Ma'am"},` },
    { text: 'Greetings from Veer Hanuman Express!' },
    { text: 'We are a Bhiwandi-based road transport and logistics company providing Full Truck Load (FTL) and commercial transport services across India. We support businesses with regular as well as spot vehicle requirements from Bhiwandi, Mumbai and surrounding industrial areas to destinations across the country.' },
    { type: 'list', heading: 'Our Transport Services', items: [
      'Pan-India FTL Service: Vehicle placement from Bhiwandi & Mumbai to major industrial hubs across South, North, West, and East India.',
      'Complete Fleet Availability:',
      'Closed Containers: 14 ft, 17 ft, 19 ft, 20 ft, 22 ft, 24 ft and 32 ft (SXL/MXL)',
      'Open Body Trucks for different load capacities',
      'Trailers for heavy machinery and specialized cargo movements',
      'Reliable Transport Support: Timely vehicle placement, safe transit coordination, regular transit updates, and prompt Proof of Delivery (POD) support.',
      'Competitive Freight Rates: Transparent and competitive freight quotations based on your route, vehicle type and load requirement.',
    ] },
    { text: 'If you have any current or upcoming dispatch requirement, kindly share the loading location, destination, vehicle type and approximate weight. We will check availability and provide our best available freight quotation.' },
    { text: 'Please find our Company Profile attached for your reference.' },
    { text: 'We look forward to supporting your regular and spot transport requirements and building a long-term business association with your organization.' },
    { text: 'Warm Regards,\nLalit Mantri\nVeer Hanuman Express\nHead Office: Asthavinayak Residency, Wing C-2, Flat No. 103, Purna Village, Bhiwandi, Dist. Thane - 421302\nCall / WhatsApp: 9057950497 | 9028224702 | 8421514702 | 7517610497\nEmail: info@veerhanumanexpress.in\nWebsite: www.veerhanumanexpress.in' },
  ];
  const rendered = renderEmail({ paragraphs });
  return { emailFormat: 'daily', subject: DAILY_SUBJECT, ...rendered };
}

function buildProposalEmail(emailFormat, party) {
  if (emailFormat === 'first_time') return buildFirstTimeEmail(party);
  if (emailFormat === 'daily') return buildDailyEmail(party);
  throw Object.assign(new Error('Email format must be first_time or daily'), { code: 'INVALID_EMAIL_FORMAT' });
}

module.exports = { FIRST_TIME_SUBJECT, DAILY_SUBJECT, buildProposalEmail, buildFirstTimeEmail, buildDailyEmail };
