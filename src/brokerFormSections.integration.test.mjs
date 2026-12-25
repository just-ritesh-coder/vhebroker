import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { createServer } from 'vite';
import { firstInvalidBrokerSection } from './utils/brokerFormSections.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const routes = [
  { from: 'Delhi', to: 'Mumbai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT', containerDetails: '32 Feet' },
  { from: 'Delhi', to: 'Mumbai', vehicleType: 'Refrigerated Truck', capacity: 'Any', capacityUnit: 'Ton' },
  { from: 'Delhi', to: 'Chennai' },
];
const broker = { id: 'fixture-broker', companyName: 'Fixture Transport', contactPerson: 'Test Contact', mobile: '9876543210', alternateMobile: '9876543211', gstin: '07AABCS1429B1ZB', address: 'Test address', city: 'Delhi', state: 'Delhi', notes: 'Original notes', status: 'inactive', routes, vehicleCapabilities: [{ vehicleType: 'Open Body', capacityTons: 15 }], employeeUpdatesRemaining: 3 };

async function setup(accountType = 'admin', enabled = false) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/' });
  const previous = new Map();
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle']) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'getComputedStyle' ? dom.window.getComputedStyle.bind(dom.window) : dom.window[key] });
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.__brokerTestAuth = { accountType, user: { canManageBrokers: enabled } };
  const vite = await createServer({ root: projectRoot, configFile: false, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false }, appType: 'custom', plugins: [{
    name: 'broker-ui-contexts', enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/pages/BrokerManagement.jsx')) return code.replace("from 'react-router-dom'", "from './__broker_test_router'");
    },
    resolveId(source, importer) {
      if (!importer?.endsWith('/src/pages/BrokerManagement.jsx')) return null;
      return ({ '../layouts/AppLayout': '\0broker-toast', '../context/AuthContext': '\0broker-auth', './__broker_test_router': '\0broker-router' })[source];
    },
    load(id) {
      if (id === '\0broker-toast') return "import React from 'react'; export const ToastContext = React.createContext(() => {});";
      if (id === '\0broker-auth') return 'export function useAuth() { return globalThis.__brokerTestAuth; }';
      if (id === '\0broker-router') return "import React from 'react'; export function useSearchParams() { return React.useState(() => new URLSearchParams()); }";
    },
  }] });
  let BrokerManagement;
  try {
    ({ default: BrokerManagement } = await vite.ssrLoadModule('/src/pages/BrokerManagement.jsx'));
  } catch (error) {
    await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
    delete globalThis.IS_REACT_ACT_ENVIRONMENT; delete globalThis.__brokerTestAuth;
    throw error;
  }
  const { brokerService } = await vite.ssrLoadModule('/src/services/brokerService.js');
  const original = { ...brokerService }; const calls = [];
  brokerService.list = async () => { calls.push(['list']); return { brokers: [broker], total: 1, pages: 1 }; };
  brokerService.stats = async () => { calls.push(['stats']); return {}; };
  brokerService.create = async (payload) => { calls.push(['create', payload]); };
  brokerService.update = async (id, payload) => { calls.push(['update', id, payload]); };
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(BrokerManagement)); });
  } catch (error) {
    await act(async () => root.unmount()); Object.assign(brokerService, original); await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
    delete globalThis.IS_REACT_ACT_ENVIRONMENT; delete globalThis.__brokerTestAuth;
    throw error;
  }
  const visible = (el) => !el.closest('[hidden]');
  return { container, calls, brokerService, dom,
    async click(label) {
      const el = [...container.querySelectorAll('button')].find((b) => visible(b) && (b.textContent.trim() === label || b.title === label || b.getAttribute('aria-label') === label));
      assert.ok(el, `button ${label}`); await act(async () => { el.click(); });
    },
    async change(selector, value) {
      const el = container.querySelector(selector); assert.ok(el, selector);
      await act(async () => { Simulate.change(el, { target: { value } }); });
    },
    active() { return container.querySelector('[role="tab"][aria-selected="true"]')?.dataset.sectionTab; },
    async dispose() {
      await act(async () => root.unmount()); Object.assign(brokerService, original); await vite.close(); dom.window.close();
      for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
      delete globalThis.IS_REACT_ACT_ENVIRONMENT; delete globalThis.__brokerTestAuth;
    },
  };
}

test('section mapping prioritizes Basic, Routes, Capability and Notes with API aliases', () => {
  assert.equal(firstInvalidBrokerSection({ 'route-r-capacity': 'Invalid', companyName: 'Required' }), 'basic');
  assert.equal(firstInvalidBrokerSection({ 'route-r-capacity': 'Invalid', 'route-r-to': 'Required' }), 'routes');
  assert.equal(firstInvalidBrokerSection({ 'route-r-customVehicleType': 'Required' }), 'capabilities');
  assert.equal(firstInvalidBrokerSection({ notes: 'Invalid' }), 'notes');
  assert.equal(firstInvalidBrokerSection({}), undefined);
});

test('mounted Edit preserves all fields, multiple destination capabilities and legacy payload through every tab', async () => {
  const ctx = await setup();
  try {
    await ctx.click('More actions'); await ctx.click('Edit Broker');
    for (const [id, expected] of Object.entries({ company_name: broker.companyName, contact_person: broker.contactPerson, mobile: broker.mobile, alt_mobile: broker.alternateMobile, gst_number: broker.gstin, address: broker.address, city: broker.city, state: broker.state, status: broker.status, notes: broker.notes })) assert.equal(ctx.container.querySelector(`#${id}`).value, expected, id);
    const before = ctx.calls.length;
    const tabs = [...ctx.container.querySelectorAll('[role="tab"]')];
    assert.deepEqual(tabs.map((tab) => tab.dataset.sectionTab), ['basic', 'routes', 'capabilities', 'notes']);
    assert.equal(ctx.container.querySelector('[data-section-tab="documents"]'), null);
    for (const label of ['Service Routes', 'Vehicle Capability', 'Notes', 'Basic Details']) await ctx.click(label);
    assert.equal(ctx.calls.length, before, 'tabs do not call APIs');
    const pressTabKey = (key) => act(async () => {
      document.activeElement.dispatchEvent(new ctx.dom.window.KeyboardEvent('keydown', { key, bubbles: true }));
    });
    ctx.container.querySelector('[data-section-tab="basic"]').focus();
    await pressTabKey('ArrowRight');
    assert.equal(ctx.active(), 'routes');
    assert.equal(document.activeElement.dataset.sectionTab, 'routes');
    await pressTabKey('End');
    assert.equal(ctx.active(), 'notes');
    assert.equal(document.activeElement.dataset.sectionTab, 'notes');
    await pressTabKey('ArrowRight');
    assert.equal(ctx.active(), 'basic');
    await pressTabKey('ArrowLeft');
    assert.equal(ctx.active(), 'notes');
    await pressTabKey('Home');
    assert.equal(ctx.active(), 'basic');
    const panelIds = new Set();
    for (const tab of tabs) {
      const panelId = tab.getAttribute('aria-controls');
      assert.ok(panelId && !panelIds.has(panelId), `unique aria-controls ${panelId}`);
      panelIds.add(panelId);
      const panel = document.getElementById(panelId);
      assert.equal(panel?.getAttribute('role'), 'tabpanel');
      assert.equal(panel?.getAttribute('aria-labelledby'), tab.id);
    }
    assert.equal(ctx.container.querySelectorAll('input[type=file]').length, 0);
    await ctx.click('Vehicle Capability');
    assert.equal(ctx.container.querySelectorAll('.broker-capabilities-table tbody tr').length, 2);
    await ctx.click('Edit capability 1 for Delhi to Mumbai');
    assert.equal(ctx.container.querySelector('input[id$="-cap-container-details"]').value, '32 Feet');
    await ctx.click('Cancel Edit');
    await ctx.click('Edit capability 2 for Delhi to Mumbai');
    assert.equal(ctx.container.querySelector('input[id$="-cap-custom-type"]').value, 'Refrigerated Truck');
    await ctx.click('Cancel Edit');
    await ctx.click('Notes'); await ctx.change('#notes', 'Updated notes');
    await ctx.click('Basic Details'); await ctx.click('Notes'); assert.equal(ctx.container.querySelector('#notes').value, 'Updated notes');
    await ctx.click('Save Broker');
    const call = ctx.calls.find(([kind]) => kind === 'update');
    assert.deepEqual(call, ['update', broker.id, { company_name: broker.companyName, contact_person: broker.contactPerson, mobile: broker.mobile, alt_mobile: broker.alternateMobile, address: broker.address, city: broker.city, state: broker.state, gst_number: broker.gstin, notes: 'Updated notes', status: broker.status, routes }]);
  } finally { await ctx.dispose(); }
});

test('mounted Add validates hidden sections, preserves typing and submits optional blank fields with existing shape', async () => {
  const ctx = await setup('employee');
  try {
    assert.equal(ctx.container.querySelector('[title="More actions"]'), null);
    await ctx.click('Add New Broker');
    assert.equal(ctx.container.querySelector('#status'), null);
    await ctx.click('Notes'); await ctx.change('#notes', 'New note'); await ctx.click('Save Broker');
    assert.equal(ctx.active(), 'basic');
    for (const [id, value] of [['company_name', 'New Transport'], ['contact_person', 'New Contact'], ['mobile', '9876543210']]) await ctx.change(`#${id}`, value);
    await ctx.click('Service Routes');
    await ctx.change('input[id$="-quick-from"]', 'Manual Origin');
    await ctx.change('input[id$="-quick-to"]', 'Manual Destination');
    await ctx.click('Add Route');
    await ctx.click('Vehicle Capability');
    assert.equal(ctx.container.querySelector('select[id$="-cap-from"]').selectedOptions[0].textContent, 'Manual Origin');
    assert.equal(ctx.container.querySelector('select[id$="-cap-to"]').selectedOptions[0].textContent, 'Manual Destination');
    await ctx.change('select[id$="-cap-vehicle"]', 'Other');
    await ctx.click('Add Capability');
    assert.match(ctx.container.textContent, /Enter the custom vehicle type/);
    await ctx.click('Notes'); await ctx.click('Save Broker'); assert.equal(ctx.active(), 'capabilities');
    assert.match(ctx.container.textContent, /unfinished vehicle capability draft/);
    await ctx.change('input[id$="-cap-custom-type"]', 'Special Truck');
    await ctx.click('Add Capability');
    assert.equal(ctx.container.querySelectorAll('.broker-capabilities-table tbody tr').length, 1);
    await ctx.click('Basic Details'); await ctx.click('Notes'); assert.equal(ctx.container.querySelector('#notes').value, 'New note');
    await ctx.click('Save Broker');
    assert.deepEqual(ctx.calls.find(([kind]) => kind === 'create'), ['create', { company_name: 'New Transport', contact_person: 'New Contact', mobile: '9876543210', alt_mobile: '', address: '', city: '', state: '', gst_number: '', notes: 'New note', routes: [{ from: 'Manual Origin', to: 'Manual Destination', vehicleType: 'Special Truck' }] }]);
  } finally { await ctx.dispose(); }
});

test('mounted edit selects API error section, retains values and blocks duplicate submissions', async () => {
  const ctx = await setup('employee', true);
  try {
    await ctx.click('More actions'); await ctx.click('Edit Broker'); assert.equal(ctx.container.querySelector('#status'), null);
    let resolveSave; let attempts = 0;
    ctx.brokerService.update = () => { attempts++; return new Promise((resolve) => { resolveSave = resolve; }); };
    const save = [...ctx.container.querySelectorAll('button')].find((el) => el.textContent.trim() === 'Save Broker');
    await act(async () => { save.click(); save.click(); }); assert.equal(attempts, 1); assert.equal(save.disabled, true);
    await act(async () => resolveSave());
    await ctx.click('More actions'); await ctx.click('Edit Broker');
    ctx.brokerService.update = async () => { throw Object.assign(new Error('Validation failed'), { data: { error: { details: { alternateMobile: 'Invalid alternate mobile' } } } }); };
    await ctx.click('Notes'); await ctx.click('Save Broker'); assert.equal(ctx.active(), 'basic');
    assert.match(ctx.container.textContent, /Invalid alternate mobile/); assert.equal(ctx.container.querySelector('#notes').value, broker.notes);
    await ctx.click('Notes'); await ctx.click('Cancel'); assert.equal(ctx.container.querySelector('[role=dialog]'), null);
  } finally { await ctx.dispose(); }
});

test('mounted Add allows empty routes and all optional fields and prevents same-tick double save', async () => {
  const ctx = await setup();
  try {
    await ctx.click('Add New Broker');
    for (const [id, value] of [['company_name', 'Minimal Transport'], ['contact_person', 'Contact'], ['mobile', '9876543210']]) await ctx.change(`#${id}`, value);
    let resolveSave; const payloads = [];
    ctx.brokerService.create = (payload) => { payloads.push(payload); return new Promise((resolve) => { resolveSave = resolve; }); };
    const save = [...ctx.container.querySelectorAll('button')].find((el) => el.textContent.trim() === 'Save Broker');
    await act(async () => { save.click(); save.click(); });
    assert.deepEqual(payloads, [{ company_name: 'Minimal Transport', contact_person: 'Contact', mobile: '9876543210', alt_mobile: '', address: '', city: '', state: '', gst_number: '', notes: '', status: 'active', routes: [] }]);
    await act(async () => resolveSave());
  } finally { await ctx.dispose(); }
});

test('Phase 2: Add defaults to Bhiwandi, supports Enter-to-add, auto-suggests state, and ignores incomplete drafts on save', async () => {
  const ctx = await setup();
  try {
    await ctx.click('Add New Broker');
    for (const [id, value] of [['company_name', 'Quick Route Transport'], ['contact_person', 'Owner'], ['mobile', '9876543210']]) {
      await ctx.change(`#${id}`, value);
    }
    await ctx.click('Service Routes');
    const fromInput = ctx.container.querySelector('input[id$="-quick-from"]');
    const toInput = ctx.container.querySelector('input[id$="-quick-to"]');
    const stateSelect = ctx.container.querySelector('select[id$="-quick-state"]');
    assert.equal(fromInput.value, 'Bhiwandi');
    assert.equal(ctx.container.querySelectorAll('.broker-routes-table tbody tr').length, 0);

    // State auto-suggestion + alias
    await ctx.change('input[id$="-quick-to"]', 'Bombay');
    assert.equal(stateSelect.value, 'Maharashtra');

    // Enter-to-add adds route without submitting Broker form, preserves origin, clears destination, focuses destination
    await act(async () => {
      toInput.dispatchEvent(new ctx.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    assert.equal(ctx.calls.some(([kind]) => kind === 'create'), false);
    assert.equal(fromInput.value, 'Bhiwandi');
    assert.equal(toInput.value, '');
    assert.equal(document.activeElement, toInput);
    assert.equal(ctx.container.querySelectorAll('.broker-routes-table tbody tr').length, 1);

    // Lowercase known city displays and adds canonical name (Patna)
    await ctx.change('input[id$="-quick-to"]', 'patna');
    assert.equal(stateSelect.value, 'Bihar');
    await ctx.click('Add Route');
    assert.match(ctx.container.querySelector('.broker-routes-table').textContent, /Patna/);

    // Duplicate route check
    await ctx.change('input[id$="-quick-to"]', 'bombay');
    await ctx.click('Add Route');
    assert.match(ctx.container.textContent, /This route is already configured/);
    assert.equal(ctx.container.querySelectorAll('.broker-routes-table tbody tr').length, 2);

    // Custom location + manual draft state (not persisted in API payload)
    await ctx.change('input[id$="-quick-to"]', 'Custom Hub');
    assert.equal(stateSelect.value, '');
    await ctx.change('select[id$="-quick-state"]', 'Gujarat');
    await ctx.click('Add Route');
    assert.equal(ctx.container.querySelectorAll('.broker-routes-table tbody tr').length, 3);
    assert.match(ctx.container.querySelector('.broker-routes-table').textContent, /GujaratDraft/);

    // Incomplete draft typed into quick-to without clicking Add Route is not saved
    await ctx.change('input[id$="-quick-to"]', 'Incomplete Draft City');
    await ctx.click('Notes');
    await ctx.click('Service Routes');
    assert.equal(ctx.container.querySelectorAll('.broker-routes-table tbody tr').length, 3);

    await ctx.click('Save Broker');
    assert.deepEqual(ctx.calls.find(([kind]) => kind === 'create'), ['create', {
      company_name: 'Quick Route Transport', contact_person: 'Owner', mobile: '9876543210',
      alt_mobile: '', address: '', city: '', state: '', gst_number: '', notes: '', status: 'active',
      routes: [{ from: 'Bhiwandi', to: 'Bombay' }, { from: 'Bhiwandi', to: 'Patna' }, { from: 'Bhiwandi', to: 'Custom Hub' }],
    }]);
  } finally { await ctx.dispose(); }
});

test('Phase 2: Edit preserves existing origins, edits route keeping capabilities, and confirms capability removal', async () => {
  const ctx = await setup();
  try {
    await ctx.click('More actions');
    await ctx.click('Edit Broker');
    await ctx.click('Service Routes');
    const fromInput = ctx.container.querySelector('input[id$="-quick-from"]');
    assert.equal(fromInput.value, 'Delhi');
    const rows = ctx.container.querySelectorAll('[id$="-panel-routes"] .broker-routes-table tbody tr');
    assert.equal(rows.length, 2);

    // Edit Delhi -> Mumbai to Pune -> Mumbai and verify both capabilities stay attached
    await ctx.click('Edit route Delhi to Mumbai');
    await ctx.change('input[id$="-quick-from"]', 'Pune');
    await ctx.click('Update Route');
    assert.equal(ctx.container.querySelectorAll('[id$="-panel-routes"] .broker-routes-table tbody tr').length, 2);

    // Remove Pune -> Mumbai (has capabilities) -> requires confirmation
    await ctx.click('Remove route Pune to Mumbai');
    assert.ok(ctx.container.querySelector('[role="alertdialog"]'));
    await ctx.click('Keep Route');
    assert.equal(ctx.container.querySelectorAll('[id$="-panel-routes"] .broker-routes-table tbody tr').length, 2);

    // Remove Delhi -> Chennai (no configured capabilities) -> removes immediately
    await ctx.click('Remove route Delhi to Chennai');
    assert.equal(ctx.container.querySelectorAll('[id$="-panel-routes"] .broker-routes-table tbody tr').length, 1);

    await ctx.click('Save Broker');
    const updateCall = ctx.calls.find(([kind]) => kind === 'update');
    assert.deepEqual(updateCall[2].routes, [
      { from: 'Pune', to: 'Mumbai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT', containerDetails: '32 Feet' },
      { from: 'Pune', to: 'Mumbai', vehicleType: 'Refrigerated Truck', capacity: 'Any', capacityUnit: 'Ton' },
    ]);
  } finally { await ctx.dispose(); }
});

test('Phase 3: dependent From/To dropdowns, multi-origin independence, capability edit/remove, and empty-route redirect', async () => {
  const ctx = await setup();
  try {
    await ctx.click('Add New Broker');
    for (const [id, value] of [['company_name', 'Cap Test Transport'], ['contact_person', 'Owner'], ['mobile', '9876543210']]) {
      await ctx.change(`#${id}`, value);
    }

    // Empty routes -> helpful empty state + navigates to Service Routes
    await ctx.click('Vehicle Capability');
    assert.match(ctx.container.textContent, /Add service routes before configuring vehicle capabilities/);
    await ctx.click('Add Service Routes');
    assert.equal(ctx.active(), 'routes');

    // Add Bhiwandi -> Kanpur, Bhiwandi -> Patna, Thane -> Delhi
    await ctx.change('input[id$="-quick-to"]', 'Kanpur');
    await ctx.click('Add Route');
    await ctx.change('input[id$="-quick-to"]', 'Patna');
    await ctx.click('Add Route');
    await ctx.change('input[id$="-quick-from"]', 'Thane');
    await ctx.change('input[id$="-quick-to"]', 'Delhi');
    await ctx.click('Add Route');

    // Switch to Vehicle Capability: verify dependent dropdowns
    await ctx.click('Vehicle Capability');
    const fromSelect = ctx.container.querySelector('select[id$="-cap-from"]');
    const toSelect = ctx.container.querySelector('select[id$="-cap-to"]');
    const originLabels = [...fromSelect.options].map((o) => o.textContent);
    assert.deepEqual(originLabels, ['Select From City', 'Bhiwandi', 'Thane']);

    // Select Bhiwandi -> To City shows only Kanpur & Patna
    await ctx.change('select[id$="-cap-from"]', fromSelect.options[1].value);
    assert.deepEqual([...toSelect.options].map((o) => o.textContent), ['Select To City', 'Kanpur', 'Patna']);
    await ctx.change('select[id$="-cap-to"]', toSelect.options[1].value);

    // Add 2 capabilities on Bhiwandi -> Kanpur
    await ctx.change('select[id$="-cap-vehicle"]', 'Container');
    await ctx.change('input[id$="-cap-container-details"]', '32 Feet');
    await ctx.change('input[id$="-cap-capacity"]', '15');
    await ctx.change('select[id$="-cap-unit"]', 'MT');
    await ctx.click('Add Capability');
    assert.equal(ctx.container.querySelectorAll('.broker-capabilities-table tbody tr').length, 1);

    await ctx.change('select[id$="-cap-vehicle"]', 'Open Body');
    await ctx.change('input[id$="-cap-capacity"]', '20');
    await ctx.change('select[id$="-cap-unit"]', 'Ton');
    await ctx.click('Add Capability');
    assert.equal(ctx.container.querySelectorAll('.broker-capabilities-table tbody tr').length, 2);

    // Switch From City to Thane -> To City resets safely and auto-selects single destination Delhi
    await ctx.change('select[id$="-cap-from"]', fromSelect.options[2].value);
    assert.deepEqual([...toSelect.options].map((o) => o.textContent), ['Select To City', 'Delhi']);
    assert.equal(toSelect.selectedOptions[0].textContent, 'Delhi');
    await ctx.change('select[id$="-cap-vehicle"]', 'Trailer');
    await ctx.change('input[id$="-cap-capacity"]', '30');
    await ctx.change('select[id$="-cap-unit"]', 'MT');
    await ctx.click('Add Capability');
    assert.equal(ctx.container.querySelectorAll('.broker-capabilities-table tbody tr').length, 3);

    // Edit capability 1 (Bhiwandi -> Kanpur) capacity from 15 to 18
    await ctx.click('Edit capability 1 for Bhiwandi to Kanpur');
    await ctx.change('input[id$="-cap-capacity"]', '18');
    await ctx.click('Update Capability');
    assert.equal(ctx.container.querySelectorAll('.broker-capabilities-table tbody tr').length, 3);

    // Remove capability 2 (Bhiwandi -> Kanpur) -> preserves capability 1
    await ctx.click('Remove capability 2 for Bhiwandi to Kanpur');
    assert.equal(ctx.container.querySelectorAll('.broker-capabilities-table tbody tr').length, 2);

    // Remove last capability on Thane -> Delhi -> preserves route Thane -> Delhi
    await ctx.click('Remove capability 2 for Thane to Delhi');
    assert.equal(ctx.container.querySelectorAll('.broker-capabilities-table tbody tr').length, 1);

    await ctx.click('Save Broker');
    assert.deepEqual(ctx.calls.find(([kind]) => kind === 'create')[1].routes, [
      { from: 'Bhiwandi', to: 'Kanpur', vehicleType: 'Container', capacity: '18', capacityUnit: 'MT', containerDetails: '32 Feet' },
      { from: 'Bhiwandi', to: 'Patna' },
      { from: 'Thane', to: 'Delhi' },
    ]);
  } finally { await ctx.dispose(); }
});
