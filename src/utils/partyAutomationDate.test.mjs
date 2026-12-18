import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatAutomationDate } from './partyAutomationDate.mjs';

const EMPTY_DATE = '\u2014';
const partyPage = readFileSync(new URL('../pages/PartyManagement.jsx', import.meta.url), 'utf8');

test('formats valid scheduled dates in the existing India timezone format', () => {
  const value = '2026-12-18T10:30:00.000Z';
  const expected = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
  assert.equal(formatAutomationDate(value), expected);
});

test('uses a clean em dash for missing and invalid schedule dates', () => {
  assert.equal(formatAutomationDate(null), EMPTY_DATE);
  assert.equal(formatAutomationDate(undefined), EMPTY_DATE);
  assert.equal(formatAutomationDate('not-a-date'), EMPTY_DATE);
});

test('Next Send uses clean fallback when automation is off or paused without a schedule', () => {
  assert.match(partyPage, /automation\.enabled \? formatAutomationDate\(automation\.nextSendAt\) : '\\u2014'/);
  assert.match(partyPage, /automation\.enabled \? 'ON' : automation\.pausedAt \? 'Paused' : 'OFF'/);
  const nextSendCell = partyPage.match(/<td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">\{automation\.enabled \? formatAutomationDate\(automation\.nextSendAt\) : '[^']+'\}<\/td>/)?.[0];
  assert.ok(nextSendCell, 'table contains a Next Send cell with an explicit empty fallback');
  assert.doesNotMatch(nextSendCell, /Ã¢â‚¬â€|Ã¢â‚¬â€œ|Ã‚/);
});
