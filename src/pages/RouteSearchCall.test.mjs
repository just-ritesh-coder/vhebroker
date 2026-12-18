import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('./RouteSearch.jsx', import.meta.url), 'utf8');
const routeService = readFileSync(new URL('../services/routeService.js', import.meta.url), 'utf8');
const whatsapp = readFileSync(new URL('../utils/routeEnquiry.mjs', import.meta.url), 'utf8');

test('Route Enquiry offers Call beside WhatsApp only for a valid matched Main Broker number', () => {
  assert.match(page, /import \{ driverTelUri \} from '..\/utils\/driverPhone\.mjs'/);
  assert.match(page, /driverTelUri\(broker\.mobile\) && \([\s\S]*?href=\{driverTelUri\(broker\.mobile\)\}[\s\S]*?aria-label=\{`Call \$\{brokerName\(broker\)\}`\}[\s\S]*?> Call/);
  assert.match(page, /openWhatsAppModal\(broker\)[\s\S]*?<MessageCircle[^>]* \/> WhatsApp/);
  assert.match(page, /className="flex flex-wrap items-center gap-2"/);
  assert.match(page, /min-h-11/);
  assert.match(page, /bg-emerald-600 px-3 py-2 text-xs font-medium text-white/);
});

test('Route Enquiry uses Main Broker matching results and does not depend on LRBroker or Broker management permission', () => {
  assert.match(page, /routeService\.findBrokers\(from, to/);
  assert.match(routeService, /request\(`\/routes\/enquiry\?/);
  assert.doesNotMatch(page, /lrBrokerService|LRBroker|canManageBrokers|brokerUpdateQuota/);
});

test('Call is a user-confirmed tel link, WhatsApp message generation remains unchanged', () => {
  assert.match(page, /href=\{driverTelUri\(broker\.mobile\)\}/);
  assert.doesNotMatch(page, /window\.open\(.*tel:|location\.href\s*=.*tel:|callPhone|placeCall/i);
  assert.match(whatsapp, /export function getWhatsAppEnquiryUrl\(mobile, remark\)/);
  assert.match(whatsapp, /return `https:\/\/wa\.me\/91\$\{match\[1\]\}\?text=\$\{encodeURIComponent\(remark\)\}`/);
  assert.match(page, /getWhatsAppEnquiryUrl\(broker\.mobile, remark\)/);
  assert.match(page, /await openWhatsApp\(enquiry\.url\)/);
});
