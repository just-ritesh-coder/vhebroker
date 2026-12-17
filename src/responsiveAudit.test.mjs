import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const dashboard = read('./pages/Dashboard.jsx');
const brokers = read('./pages/BrokerManagement.jsx');
const routeSearch = read('./pages/RouteSearch.jsx');
const employees = read('./pages/EmployeeManagement.jsx');
const app = read('./App.jsx');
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
  assert.match(loadForm, /grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3/);
  assert.match(loadForm, /flex justify-end gap-2/);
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
