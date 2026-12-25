import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const dashboard = read('./pages/Dashboard.jsx');
const brokers = read('./pages/BrokerManagement.jsx');
const routeSearch = read('./pages/RouteSearch.jsx');
const employees = read('./pages/EmployeeManagement.jsx');
const admins = read('./pages/AdminManagement.jsx');
const parties = read('./pages/PartyManagement.jsx');
const app = read('./App.jsx');
const shell = read('./layouts/AppLayout.jsx');
const header = read('./layouts/Header.jsx');
const sidebar = read('./layouts/Sidebar.jsx');
const loads = read('./pages/LoadManagementWorkflow.jsx');
const loadForm = read('./components/LoadEntryForm.jsx');
const quoteDashboard = read('./quote/pages/Dashboard.jsx');
const quoteForm = read('./quote/pages/CreateQuotation.jsx');
const quoteCustomers = read('./quote/pages/Customers.jsx');
const quoteStyles = read('./quote/quote.css');
const settings = read('./pages/Settings.jsx');
const cityAutocomplete = read('./components/CityAutocomplete.jsx');
const mobileStyles = read('./mobile.css');

test('Dashboard KPI cards avoid narrow three-column mobile layout', () => {
  assert.match(dashboard, /grid-cols-1 min-\[640px\]:grid-cols-2 desktop:grid-cols-3/);
  assert.match(dashboard, /flex flex-wrap gap-2\.5/);
});

test('Broker list and overview use mobile-safe cards and KPI sizing', () => {
  assert.match(brokers, /grid-cols-1 min-\[640px\]:grid-cols-2 desktop:grid-cols-3/);
  assert.match(brokers, /grid grid-cols-1 min-\[700px\]:grid-cols-2 desktop:grid-cols-3/);
  assert.match(brokers, /mobile-untruncate break-words text-sm font-bold[^>]*>\{b\.company_name\}/);
  assert.match(brokers, /mobile-pad mobile-form p-6 grid grid-cols-2/);
  assert.match(brokers, /<table className="mobile-table w-full text-xs" aria-label="Broker vehicle capabilities"/);
});

test('Route Enquiry stacks its search form and presents results as mobile cards', () => {
  assert.match(routeSearch, /grid grid-cols-1 min-\[480px\]:grid-cols-2 md:grid-cols-3 desktop:grid-cols-6/);
  assert.match(routeSearch, /className="mobile-table w-full" aria-label="Route enquiry results"/);
  assert.match(routeSearch, /flex flex-wrap/);
});

test('Employee Management keeps its desktop table and uses cards with wrapping actions on mobile', () => {
  assert.match(employees, /hidden overflow-x-auto desktop:block/);
  assert.match(employees, /grid gap-3 p-3 desktop:hidden/);
  assert.match(employees, /function EmployeeCard\(/);
  assert.match(employees, /break-all font-mono text-xs text-slate-600/);
  assert.match(employees, /flex min-w-0 flex-wrap gap-2 border-t/);
  assert.match(employees, /flex flex-col gap-3 py-4 text-sm sm:flex-row/);
  assert.match(app, /accountType === 'admin' && <Route path="\/settings\/employees"/);
});

test('Party Management sidebar label truncates safely in the responsive navigation', () => {
  assert.match(read('./layouts/Sidebar.jsx'), /label: 'Party Management'/);
  assert.match(read('./layouts/Sidebar.jsx'), /min-w-0 flex-1 truncate">\{label\}/);
  assert.match(read('./layouts/Header.jsx'), /crumbs: \['Dashboard', 'Party Management'\]/);
  assert.match(read('./pages/PartyManagement.jsx'), /<PageHeader title="Party Management"/);
});

test('Quotation screens use responsive stacking and isolate intentional table scrolling', () => {
  assert.match(quoteDashboard, /overflowX: 'auto'/);
  assert.match(quoteDashboard, /className="rate-table"/);
  assert.match(quoteForm, /<div style=\{\{ overflowX: 'auto' \}\}>\s*<table className="rate-table" style=\{\{ minWidth: '800px' \}\}>/);
  assert.match(quoteStyles, /@media \(max-width: 900px\)[\s\S]*?\.quote-app \.grid-2 \{ grid-template-columns: 1fr; \}/);
  assert.match(quoteStyles, /\.quote-dashboard \.rate-table \{ min-width: 680px; \}/);
  assert.match(quoteCustomers, /gridTemplateColumns: 'repeat\(auto-fill, minmax\(350px, 1fr\)\)'/);
  assert.match(quoteStyles, /\.quote-customer-grid \{ grid-template-columns: minmax\(0, 1fr\) !important; \}/);
});

test('Load register, entry form, details and delivery actions have mobile-safe layouts', () => {
  assert.match(loads, /mobile-table w-full/);
  assert.match(loads, /flex flex-wrap gap-2/);
  assert.match(loads, /grid grid-cols-1 sm:grid-cols-2 gap-x-5/);
  assert.match(loads, /min-w-0 max-w-full resize-y/);
  assert.match(loadForm, /grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3/);
  assert.match(loadForm, /grid-cols-\[minmax\(0,1fr\)_5\.5rem\]/);
  assert.match(loadForm, /load-form-footer sticky bottom-0/);
});

test('Active E-Way cards apply matching filters, show selection, and clear without resetting search', () => {
  assert.match(loads, /E-Way Expiring Soon.*48h/);
  assert.match(loads, /E-Way Expires Today/);
  assert.match(loads, /Expired E-Way Bills/);
  assert.match(loads, /active=\{ewayFilter === 'expiresToday'\}/);
  assert.match(loads, /aria-pressed=\{active\}/);
  assert.match(loads, /ewayStatus: registerView === 'active' \? ewayFilter \|\| undefined : undefined/);
  assert.match(loads, /onClick=\{\(\) => toggleEwayFilter\(ewayFilter\)\}>Clear E-Way filter/);
  assert.match(loads, /function toggleEwayFilter\(value\) \{ setPage\(1\); setEwayFilter\(\(current\) => current === value \? '' : value\); \}/);
  assert.match(loads, /grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5/);
});

test('LR Management exposes responsive internal Parties tab and flexible saved/custom Party autocomplete', () => {
  assert.match(loads, /aria-label="LR Management sections"/);
  assert.match(loads, /aria-selected=\{sectionTab === 'parties'\}/);
  assert.match(loads, /grid min-w-0 grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3/);
  assert.match(loadForm, /function LRPartyAutocomplete\(/);
  assert.match(loadForm, /Search saved Parties or type a new name/);
  assert.match(loadForm, /lrPartyService\.list\(\{ q: term, limit: 8 \}\)/);
  assert.match(loadForm, /contactNumber: item\.contactNumber/);
  assert.match(loadForm, /function select\(item\) \{ const name = item\.name \|\| ''; onChange\(\{ party: null, name, contactNumber: item\.contactNumber/);
  assert.match(loadForm, /\.\.\.value, party: null, name/);
  assert.match(loadForm, /load-entry-\$\{role\.toLowerCase\(\)\}/);
  assert.match(loadForm, /partyList\('consignors', 'Consignor'\)/);
  assert.match(loadForm, /partyList\('consignees', 'Consignee'\)/);
  assert.match(loadForm, /role="listbox"/);
});

test('LR Management Brokers tab and New/Edit Load LRBroker autocomplete stay isolated and mobile/keyboard usable', () => {
  assert.match(loads, /aria-selected=\{sectionTab === 'brokers'\}/);
  assert.match(loads, /LR Brokers/);
  assert.match(loads, /grid min-w-0 grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3/);
  assert.match(loadForm, /function LRBrokerAutocomplete\(/);
  assert.match(loadForm, /lrBrokerService\.list\(\{ q: term, limit: 8 \}\)/);
  assert.match(loadForm, /Search saved Brokers or type a new name/);
  assert.match(loadForm, /onChange\(\{ name, contactNumber: item\.contactNumber \|\| '' \}\)/);
  assert.match(loadForm, /event\.key === 'ArrowDown'/);
  assert.match(loadForm, /event\.key === 'ArrowUp'/);
  assert.match(loadForm, /event\.key === 'Enter' && activeIndex >= 0/);
  assert.match(loadForm, /event\.key === 'Escape'/);
  assert.match(loadForm, /id="load-entry-lr-broker-name"/);
  assert.match(loadForm, /id="load-entry-lr-broker-contact"/);
  assert.match(loadForm, /<LRBrokerAutocomplete value=\{form\.lrBroker\}/);
  assert.doesNotMatch(loadForm, /Existing Broker|Custom Broker|brokerMode|brokerService|PartyPicker/);
  assert.doesNotMatch(loadForm.slice(loadForm.indexOf('const data = {'), loadForm.indexOf('await loadService.create(data)')), /brokerMode|customBroker|brokerService/);
});

test('Settings, modals and autocomplete stay within mobile widths and safe areas', () => {
  assert.match(settings, /grid grid-cols-1 lg:grid-cols-3/);
  assert.match(settings, /grid grid-cols-1 sm:grid-cols-2/);
  assert.match(mobileStyles, /\.modal-overlay \{\s*padding: 0;/);
  assert.match(mobileStyles, /\.modal-panel \{\s*height: 100%;[\s\S]*?max-width: none;/);
  assert.match(mobileStyles, /--safe-top: env\(safe-area-inset-top/);
  assert.match(cityAutocomplete, /city-options absolute z-50 left-0 right-0/);
  assert.match(mobileStyles, /\.city-options \{\s*max-height: min\(13rem, 40vh\);/);
});

test('Employee management remains admin-gated and desktop sidebar navigation remains breakpoint-aligned', () => {
  assert.match(app, /accountType === 'admin' && <Route path="\/settings\/employees"/);
  assert.match(mobileStyles, /@media \(max-width: 1099\.98px\)/);
  assert.match(mobileStyles, /\.app-main,\s*\.modal-body \{[\s\S]*?overflow-wrap: anywhere;/);
});

test('Mobile shell keeps navigation, account actions, and drawer controls reachable with touch-sized targets', () => {
  assert.match(header, /mobile-header desktop:hidden/);
  assert.match(header, /aria-label=\{sidebarOpen \? 'Close navigation' : 'Open navigation'\}/);
  assert.match(header, /aria-label="Sign out"/);
  assert.match(sidebar, /aria-label="Switch section"/);
  assert.match(sidebar, /aria-label=\{quoteMode \? 'VHE-Q navigation' : 'Main navigation'\}/);
  assert.match(sidebar, /aria-label="Sign out"/);
  assert.match(shell, /app-main w-full min-w-0 flex-1 min-h-0 overflow-y-auto/);
  assert.match(mobileStyles, /\.mobile-sidebar button,\s*\.mobile-sidebar a \{\s*min-height: 3rem;/);
  assert.match(mobileStyles, /\.mobile-sidebar button \{\s*min-width: 3rem;/);
});

test('Party and account tables switch to mobile-safe layouts with reachable actions', () => {
  assert.match(parties, /hidden overflow-x-auto desktop:block/);
  assert.match(parties, /grid gap-3 p-3 desktop:hidden/);
  assert.match(parties, /flex min-w-0 flex-wrap gap-2 border-t/);
  assert.match(parties, /break-words text-lg font-bold/);
  assert.match(admins, /hidden md:block overflow-x-auto/);
  assert.match(admins, /md:hidden/);
  assert.match(admins, /flex flex-wrap gap-2/);
  assert.match(loads, /load-detail-actions flex flex-wrap gap-2/);
  assert.match(loads, /detail\('Broker Name', broker\.name \|\| broker\.companyName \|\| 'No Broker'\)/);
  assert.match(loads, /detail\('Broker Contact', broker\.mobile\)/);
  assert.doesNotMatch(loads, /BrokerAssignmentDialog|brokerEditorLoad|onManageBroker|Add Broker|Change Broker/);
});
