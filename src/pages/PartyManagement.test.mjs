import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('./PartyManagement.jsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../mobile.css', import.meta.url), 'utf8');
const sidebar = readFileSync(new URL('../layouts/Sidebar.jsx', import.meta.url), 'utf8');
const layout = readFileSync(new URL('../layouts/AppLayout.jsx', import.meta.url), 'utf8');
const header = readFileSync(new URL('../layouts/Header.jsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
const loads = readFileSync(new URL('./LoadManagementWorkflow.jsx', import.meta.url), 'utf8');
const mainPartyService = readFileSync(new URL('../services/partyService.js', import.meta.url), 'utf8');
const lrPartyService = readFileSync(new URL('../services/lrPartyService.js', import.meta.url), 'utf8');

test('desktop Parties table and mobile cards are mutually exclusive at the app breakpoint', () => {
  assert.match(page, /hidden overflow-x-auto desktop:block/);
  assert.match(page, /grid gap-3 p-3 desktop:hidden/);
  assert.match(page, /<table className="w-full text-sm">/);
  assert.match(page, /<PartyCard key=\{party\._id\}/);
});

test('mobile Party cards show names, contact, optional email and GSTIN, status, and proposal state', () => {
  assert.match(page, /function PartyCard\(/);
  assert.match(page, /<h2 className="break-words[^>]*>\{party\.companyName\}/);
  assert.match(page, /party\.contactPerson &&/);
  assert.match(page, /party\.mobile &&/);
  assert.match(page, /partyEmail &&/);
  assert.match(page, /party\.gstin &&/);
  assert.match(page, /<StatusBadge status=\{party\.status\}/);
  assert.match(page, /automationLabel/);
  assert.match(page, /Last sent:/);
});

test('mobile cards retain View, Send Proposal and current Admin/Employee action permissions', () => {
  assert.match(page, /onView\(party\)/);
  assert.match(page, /onSend\(party\)/);
  assert.match(page, /disabled=\{!partyEmail \|\| sendingNow\}/);
  assert.match(page, /!isEmployee && <>[\s\S]*onEdit\(party\)[\s\S]*onToggleStatus\(party\)/);
  assert.match(page, /isAdmin && <DangerButton[^>]*onClick=\{\(\) => onPermanentDelete\(party\)\}/);
  assert.match(page, /!isAdmin \|\| permanentDeleteStep !== 2 \|\| permanentDeleteConfirmation !== 'DELETE'/);
  assert.match(page, /isAdmin && <DangerButton[^>]*onClick=\{\(\) => requestPermanentDelete\(viewing\)\}/);
});

test('Party search and both existing filters retain their API query semantics', () => {
  assert.match(page, /aria-label="Search parties"/);
  assert.match(page, /Search company, contact, email or mobile/);
  assert.match(page, /partyService\.list\(\{ page, limit: 12, q: search\.trim\(\) \|\| undefined, status: status \|\| undefined, automation: automationFilter \|\| undefined \}\)/);
  assert.match(page, /aria-label="Party status"/);
  assert.match(page, /aria-label="Automation filter"/);
  assert.match(page, /setSearch\(e\.target\.value\); setPage\(1\)/);
});

test('Party contact chips support arrays, comma/Enter creation, removal and legacy fallback', () => {
  assert.match(page, /emails: \[\]/);
  assert.match(page, /mobiles: \[\]/);
  assert.match(page, /function ContactListInput/);
  assert.match(page, /draft\.split\(','\)/);
  assert.match(page, /event\.key === 'Enter' \|\| event\.key === ','/);
  assert.match(page, /onChange\(values\.filter\(\(item\) => item !== value\)\)/);
  assert.match(page, /contactList\(party\.emails, party\.email, normalizeEmail\)/);
  assert.match(page, /contactList\(party\.mobiles, party\.mobile, normalizeMobile\)/);
});

test('Party contact form validates Indian mobiles and mirrors primary contacts in the save payload', () => {
  assert.match(page, /function isIndianMobile/);
  assert.match(page, /Enter valid Indian mobile numbers/);
  assert.match(page, /raw\.replace\(\/\[\(\)\\s-\]\/g/);
  assert.match(page, /Array\.isArray\(value\) && value\.length \? value : \[value \|\| fallback\]/);
  assert.match(page, /email: emails\[0\] \|\| ''/);
  assert.match(page, /emails, mobile: mobiles\[0\] \|\| ''/);
  assert.match(page, /mobiles \}/);
});

test('Party pagination stays available and stacks on narrow screens', () => {
  assert.match(page, /pages > 1/);
  assert.match(page, /Page \{page\} of \{pages\}/);
  assert.match(page, /flex flex-col gap-3 py-4 text-sm sm:flex-row/);
  assert.match(page, /Previous/);
  assert.match(page, /Next/);
});

test('Party forms and profile use narrow-screen columns and safe long-text wrapping', () => {
  assert.match(page, /grid grid-cols-1 sm:grid-cols-2 gap-4 p-6/);
  assert.match(page, /break-all text-slate-700/);
  assert.match(page, /font-mono text-xs text-slate-700/);
  assert.match(page, /grid grid-cols-1 gap-3 mt-3 text-sm sm:grid-cols-2/);
  assert.match(page, /max-w-7xl mx-auto/);
  assert.match(page, /flex flex-wrap justify-between gap-2/);
  assert.match(page, /break-words \[overflow-wrap:anywhere\].*master record will be permanently removed/s);
  assert.match(page, /flex flex-wrap justify-end gap-2/);
  assert.match(styles, /\.modal-overlay\s*\{\s*padding:\s*0;/);
  assert.match(styles, /\.modal-panel\s*\{\s*height:\s*100%;/);
});

test('Party proposal activity, automation indicators, and Change #7 dependency dialog remain present', () => {
  assert.match(page, /Proposal Email Activity/);
  assert.match(page, /Proposal Email Automation/);
  assert.match(page, /Permanently Delete Party/);
  assert.match(page, /Historical Loads, proposal email history, and stored historical snapshots will remain/);
  assert.match(page, /Linked records: \$\{summary\}/);
});

test('manual Party email requires a visible format choice and blocks duplicate submission', () => {
  assert.match(page, /title="Select Email Format"/);
  assert.match(page, /Format 1 - First-Time \/ Introduction/);
  assert.match(page, /Attachments: Company Profile \+ KYC Documents/);
  assert.match(page, /Format 2 - Daily Email/);
  assert.match(page, /Company Profile only/);
  assert.match(page, /sendInFlight\.current \|\| !\['first_time', 'daily'\]\.includes\(emailFormat\)/);
  assert.match(page, /partyService\.sendNow\(partyId, emailFormat\)/);
  assert.match(mainPartyService, /async sendNow\(id, emailFormat\)[\s\S]*JSON\.stringify\(\{ emailFormat \}\)/);
  assert.doesNotMatch(page, /filePath|filename\s*:/i);
  assert.match(page, /setEmailFormat\(isAdmin \? 'first_time' : 'daily'\)/);
  assert.match(page, /\{isAdmin && <label[\s\S]*?value="first_time"/);
});

test('email history displays format labels when present and keeps legacy rows readable', () => {
  assert.match(page, /log\.emailFormat \? ` · \$\{log\.emailFormat === 'first_time' \? 'First-Time \/ Introduction' : 'Daily'\}` : ''/);
  assert.match(page, /Array\.isArray\(log\.recipientEmails\) && log\.recipientEmails\.length/);
  assert.match(page, /log\.recipientEmail \? \[log\.recipientEmail\]/);
  assert.match(page, /recipients\.join\(', '\)/);
});

test('Party navigation closes the mobile drawer, and the drawer does not offset main content', () => {
  assert.match(sidebar, /to: '\/parties',\s+icon: Building2,\s+label: 'Party Management'/);
  assert.match(sidebar, /onClick=\{onNavigate\}/);
  assert.match(layout, /if \(!window\.matchMedia\('\(min-width: 1100px\)'\)\.matches\) setSidebarOpen\(false\)/);
  assert.match(layout, /app-main w-full min-w-0/);
  assert.match(sidebar, /mobile-sidebar fixed/);
  assert.match(sidebar, /<span className="min-w-0 flex-1 truncate">\{label\}<\/span>/);
});

test('Main Party Management label changes while LR Parties, routes, and separate directories remain intact', () => {
  assert.match(sidebar, /to: '\/parties',\s+icon: Building2,\s+label: 'Party Management'/);
  assert.doesNotMatch(sidebar, /to: '\/parties',[^\n]*label: 'Parties'/);
  assert.match(page, /<PageHeader title="Party Management"/);
  assert.match(header, /'\/parties':\s*\{ title: 'Party Management',\s+crumbs: \['Dashboard', 'Party Management'\] \}/);
  assert.match(app, /<Route path="\/parties" element=\{<SectionRoute permission="party_management"><PartyManagement \/><\/SectionRoute>\}/);
  assert.match(page, /<PrimaryButton onClick=\{openAdd\}>[\s\S]*?Add Party/);
  assert.match(page, /partyService\.list\(/);
  assert.match(loads, /aria-label="LR Management sections"/);
  assert.match(loads, />Loads<\/button>[\s\S]*?>Parties<\/button>[\s\S]*?>Brokers<\/button>/);
  assert.match(loads, /lrPartyService\.list\(/);
  assert.match(mainPartyService, /request\(`\/parties/);
  assert.match(lrPartyService, /request\(`?\/lr-parties/);
  assert.doesNotMatch(page, /lrPartyService|LRParty/);
  assert.doesNotMatch(loads, /partyService\.list\(/);
});
