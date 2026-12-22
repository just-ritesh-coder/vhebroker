import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { driverTelUri } from '../utils/driverPhone.mjs';

const page = readFileSync(new URL('./BrokerManagement.jsx', import.meta.url), 'utf8');

test('Broker cards offer Call beside WhatsApp only when the shared helper accepts the primary mobile', () => {
  assert.match(page, /const callHref = driverTelUri\(b\.mobile\);/);
  assert.match(page, /\{callHref && <a\s+href=\{callHref\}[\s\S]*?aria-label=\{`Call \$\{b\.company_name \|\| b\.companyName[\s\S]*?<PhoneCall[\s\S]*?\/> Call/);
  assert.match(page, /onClick=\{onWhatsApp\}[\s\S]*?<MessageCircle[^>]* \/> WhatsApp/);
  assert.equal(driverTelUri('9057950497'), 'tel:9057950497');
  assert.equal(driverTelUri('+91 90579 50497'), 'tel:+919057950497');
  assert.equal(driverTelUri('not a number'), null);
});

test('Broker profile uses the same primary mobile sanitizer and hides Call for invalid numbers', () => {
  assert.match(page, /driverTelUri\(selected\.mobile\) && <a href=\{driverTelUri\(selected\.mobile\)\} aria-label=\{`Call \$\{selected\.company_name/);
  assert.match(page, /<PhoneCall className="w-3\.5 h-3\.5" aria-hidden="true" \/> Call/);
});

test('Call visibility follows Broker view visibility and does not depend on edit permission or mutation handlers', () => {
  const cardStart = page.indexOf('function BrokerCard({');
  const cardEnd = page.indexOf('\nfunction ', cardStart + 1);
  const card = page.slice(cardStart, cardEnd < 0 ? undefined : cardEnd);
  assert.ok(cardStart >= 0);
  assert.match(card, /\{callHref && <a/);
  assert.doesNotMatch(card, /canManageBrokers\s*&&\s*callHref|callHref[\s\S]{0,80}canManageBrokers/);
  assert.doesNotMatch(card, /brokerService\.(update|patch)|onEdit\(.*call/i);
  assert.match(page, /onWhatsApp=\{\(\) => openWhatsApp\(b\)\}/);
});

test('Call actions are sanitized tel anchors, not quota or Broker update operations', () => {
  assert.match(page, /import \{ driverTelUri \} from '..\/utils\/driverPhone\.mjs'/);
  assert.match(page, /href=\{callHref\}/);
  assert.match(page, /href=\{driverTelUri\(selected\.mobile\)\}/);
  assert.doesNotMatch(page, /window\.open\(.*tel:|location\.href\s*=.*tel:|callPhone|placeCall/i);
});
