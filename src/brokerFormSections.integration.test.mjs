import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { createServer } from 'vite';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const defaultBroker = {
  id: 'fixture-broker', companyName: 'Fixture Transport', contactPerson: 'Test Contact', mobile: '9876543210', alternateMobile: '9876543211',
  gstin: '07AABCS1429B1ZB', address: 'Test address', city: 'Delhi', state: 'Delhi', notes: 'Original notes', status: 'inactive',
  routes: [
    { from: 'Delhi', to: 'Mumbai', vehicleType: 'Container', capacity: '15-20', capacityUnit: 'MT', containerDetails: '32 Feet' },
    { from: 'Delhi', to: 'Jaipur', vehicleType: 'Open Body', capacity: '20', capacityUnit: 'Ton' },
    { from: 'Pune', to: 'Chennai' },
  ],
  vehicleCapabilities: [{ vehicleType: 'Open Body', capacityTons: 15 }], employeeUpdatesRemaining: 3,
};

async function setup({ accountType = 'admin', enabled = false, broker = defaultBroker } = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/' });
  const previous = new Map();
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle']) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'getComputedStyle' ? dom.window.getComputedStyle.bind(dom.window) : dom.window[key] });
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.__brokerTestAuth = { accountType, user: { canManageBrokers: enabled } };
  const vite = await createServer({
    root: projectRoot, configFile: false, optimizeDeps: { noDiscovery: true, entries: [] },
    server: { middlewareMode: true, hmr: false }, appType: 'custom',
    plugins: [{
      name: 'broker-ui-contexts', enforce: 'pre',
      transform(code, id) { return id.endsWith('/src/pages/BrokerManagement.jsx') ? code.replace("from 'react-router-dom'", "from './__broker_test_router'") : undefined; },
      resolveId(source, importer) {
        if (!importer?.endsWith('/src/pages/BrokerManagement.jsx')) return null;
        return ({ '../layouts/AppLayout': '\0broker-toast', '../context/AuthContext': '\0broker-auth', './__broker_test_router': '\0broker-router' })[source] || null;
      },
      load(id) {
        if (id === '\0broker-toast') return "import React from 'react'; export const ToastContext = React.createContext(() => {});";
        if (id === '\0broker-auth') return 'export function useAuth() { return globalThis.__brokerTestAuth; }';
        if (id === '\0broker-router') return "import React from 'react'; export function useSearchParams() { return React.useState(() => new URLSearchParams()); }";
        return undefined;
      },
    }],
  });
  let BrokerManagement;
  try { ({ default: BrokerManagement } = await vite.ssrLoadModule('/src/pages/BrokerManagement.jsx')); } catch (error) {
    await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
    delete globalThis.IS_REACT_ACT_ENVIRONMENT; delete globalThis.__brokerTestAuth; throw error;
  }
  const { brokerService } = await vite.ssrLoadModule('/src/services/brokerService.js');
  const original = { ...brokerService }; const calls = [];
  brokerService.list = async () => { calls.push(['list']); return { brokers: [broker], total: 1, pages: 1 }; };
  brokerService.stats = async () => { calls.push(['stats']); return {}; };
  brokerService.create = async (payload) => { calls.push(['create', payload]); };
  brokerService.update = async (id, payload) => { calls.push(['update', id, payload]); };
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  try { await act(async () => { root.render(React.createElement(BrokerManagement)); }); } catch (error) {
    await act(async () => root.unmount()); Object.assign(brokerService, original); await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
    delete globalThis.IS_REACT_ACT_ENVIRONMENT; delete globalThis.__brokerTestAuth; throw error;
  }
  const visible = (el) => !el.closest('[hidden]');
  return {
    container, calls, brokerService, dom,
    async click(label, occurrence = 0) {
      const matches = [...container.querySelectorAll('button')].filter((button) => visible(button) && (button.textContent.trim() === label || button.title === label || button.getAttribute('aria-label') === label));
      const element = matches[occurrence]; assert.ok(element, `button ${label} (${occurrence})`); await act(async () => element.click());
    },
    async change(selector, value) {
      const element = selector.startsWith('#') ? document.getElementById(selector.slice(1)) : container.querySelector(selector);
      assert.ok(element, selector);
      await act(async () => Simulate.change(element, { target: { value } }));
    },
    async press(selector, key) {
      const element = selector.startsWith('#') ? document.getElementById(selector.slice(1)) : container.querySelector(selector);
      assert.ok(element, selector);
      await act(async () => Simulate.keyDown(element, { key, code: key, keyCode: key === 'Enter' ? 13 : 0, which: key === 'Enter' ? 13 : 0 }));
    },
    activeModal() { return container.querySelector('[role="dialog"]'); },
    async dispose() {
      await act(async () => root.unmount()); Object.assign(brokerService, original); await vite.close(); dom.window.close();
      for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
      delete globalThis.IS_REACT_ACT_ENVIRONMENT; delete globalThis.__brokerTestAuth;
    },
  };
}

async function fillRequired(ctx, prefix) {
  await ctx.change('#company_name', `${prefix} Transport`);
  await ctx.change('#contact_person', 'Owner');
  await ctx.change('#mobile', '9876543210');
}

async function addOrigin(ctx, from, state, cities) {
  await ctx.click('Add Another From City');
  const fromInputs = ctx.container.querySelectorAll('input[id$="-from"]');
  await ctx.change(`#${fromInputs[fromInputs.length - 1].id}`, from);
  const stateSelects = ctx.container.querySelectorAll('select[id$="-state"]');
  await ctx.change(`#${stateSelects[stateSelects.length - 1].id}`, state);
  const cityInputs = ctx.container.querySelectorAll('input[id$="-cities"]');
  const cityInput = cityInputs[cityInputs.length - 1];
  for (const city of cities) { await ctx.change(`#${cityInput.id}`, city); await ctx.press(`#${cityInput.id}`, 'Enter'); }
}

test('mounted Add renders broker details before the corridor editor and saves independent destinations', async () => {
  const ctx = await setup();
  try {
    await ctx.click('Add New Broker'); await fillRequired(ctx, 'New'); await addOrigin(ctx, 'Mumbai', 'Maharashtra', ['Delhi', 'Jaipur']);
    const modalText = ctx.activeModal().textContent;
    assert.ok(modalText.indexOf('Basic Broker Details') < modalText.indexOf('Service Route Corridors'));
    assert.ok(modalText.indexOf('Company / Transporter Name') < modalText.indexOf('From City 1'));
    assert.match(modalText, /Destination: Delhi/); assert.match(modalText, /Destination: Jaipur/);
    assert.equal(ctx.container.querySelectorAll('button[aria-label^="Remove destination"]').length, 2);
    const capabilityGrid = ctx.container.querySelector('[data-testid="destination-capability-grid"]');
    assert.ok(capabilityGrid);
    assert.match(capabilityGrid.className, /grid-cols-1/);
    assert.match(capabilityGrid.className, /lg:grid-cols-2/);
    assert.deepEqual([...ctx.container.querySelectorAll('[data-testid="destination-capability-card"]')].map((card) => card.dataset.destination), ['Delhi', 'Jaipur']);
    const vehicles = ctx.container.querySelectorAll('select[id$="-vehicle"]'); const capacities = ctx.container.querySelectorAll('input[id$="-capacity"]'); const units = ctx.container.querySelectorAll('select[id$="-unit"]');
    assert.equal(vehicles.length, 2); assert.equal(capacities[1].value, '');
    await ctx.change(`#${vehicles[0].id}`, 'Full Body'); await ctx.change(`#${capacities[0].id}`, '15'); await ctx.change(`#${units[0].id}`, 'MT');
    await ctx.change(`#${vehicles[1].id}`, 'Container'); await ctx.change(`#${capacities[1].id}`, '20'); await ctx.change(`#${units[1].id}`, 'MT');
    await ctx.click('Save Broker');
    const create = ctx.calls.find(([kind]) => kind === 'create'); assert.ok(create);
    assert.deepEqual(create[1].routes, [
      { from: 'Mumbai', to: 'Delhi', vehicleType: 'Full Body', capacity: '15', capacityUnit: 'MT' },
      { from: 'Mumbai', to: 'Jaipur', vehicleType: 'Container', capacity: '20', capacityUnit: 'MT', containerDetails: '' },
    ]);
    assert.doesNotMatch(JSON.stringify(create[1]), /Maharashtra/);
  } finally { await ctx.dispose(); }
});

test('mounted Add isolates capability edits and destination removal', async () => {
  const ctx = await setup();
  try {
    await ctx.click('Add New Broker'); await fillRequired(ctx, 'Isolation'); await addOrigin(ctx, 'Mumbai', 'Maharashtra', ['Delhi', 'Jaipur']);
    let capacities = ctx.container.querySelectorAll('input[id$="-capacity"]'); const vehicles = ctx.container.querySelectorAll('select[id$="-vehicle"]'); const units = ctx.container.querySelectorAll('select[id$="-unit"]');
    await ctx.change(`#${vehicles[0].id}`, 'Full Body'); await ctx.change(`#${capacities[0].id}`, '15'); await ctx.change(`#${units[0].id}`, 'MT');
    await ctx.change(`#${vehicles[1].id}`, 'Container'); await ctx.change(`#${capacities[1].id}`, '20'); await ctx.change(`#${units[1].id}`, 'MT');
    await ctx.change(`#${capacities[0].id}`, '18'); capacities = ctx.container.querySelectorAll('input[id$="-capacity"]');
    assert.equal(capacities[0].value, '18'); assert.equal(capacities[1].value, '20');
    await ctx.click('Remove Capability', 0);
    const afterRemove = ctx.container.querySelectorAll('select[id$="-vehicle"]');
    assert.equal(afterRemove[0].value, ''); assert.equal(afterRemove[1].value, 'Container');
    await ctx.click('Remove destination Jaipur');
    assert.doesNotMatch(ctx.activeModal().textContent, /Destination: Jaipur/); assert.match(ctx.activeModal().textContent, /Destination: Delhi/);
  } finally { await ctx.dispose(); }
});

test('mounted Add supports multiple origin groups and Cancel without saving', async () => {
  const ctx = await setup({ accountType: 'employee' });
  try {
    await ctx.click('Add New Broker'); await fillRequired(ctx, 'Origins');
    await addOrigin(ctx, 'Mumbai', 'Maharashtra', ['Delhi']); await addOrigin(ctx, 'Pune', 'Maharashtra', ['Jaipur']);
    assert.equal(ctx.container.querySelectorAll('input[id$="-from"]').length, 2); assert.match(ctx.activeModal().textContent, /From City 1/); assert.match(ctx.activeModal().textContent, /From City 2/);
    await ctx.click('Cancel'); assert.equal(ctx.activeModal(), null); assert.equal(ctx.calls.some(([kind]) => kind === 'create'), false);
  } finally { await ctx.dispose(); }
});

test('mounted Edit preserves unequal destination capabilities and saves only the edited destination', async () => {
  const ctx = await setup();
  try {
    await ctx.click('More actions'); await ctx.click('Edit Broker');
    const modalText = ctx.activeModal().textContent;
    assert.ok(modalText.indexOf('Basic Broker Details') < modalText.indexOf('Service Route Corridors'));
    assert.ok(modalText.indexOf('Company / Transporter Name') < modalText.indexOf('From City 1'));
    const capacities = ctx.container.querySelectorAll('input[id$="-capacity"]'); const vehicles = ctx.container.querySelectorAll('select[id$="-vehicle"]');
    assert.equal(capacities.length, 3); assert.equal(capacities[0].value, '15-20'); assert.equal(capacities[1].value, '20'); assert.equal(vehicles[0].value, 'Container'); assert.equal(vehicles[1].value, 'Open Body');
    await ctx.change(`#${capacities[0].id}`, '18'); assert.equal(ctx.container.querySelectorAll('input[id$="-capacity"]')[1].value, '20');
    await ctx.click('Save Broker'); const update = ctx.calls.find(([kind]) => kind === 'update'); assert.ok(update);
    assert.deepEqual(update[2].routes.slice(0, 3), [
      { from: 'Delhi', to: 'Mumbai', vehicleType: 'Container', capacity: '18', capacityUnit: 'MT', containerDetails: '32 Feet' },
      { from: 'Delhi', to: 'Jaipur', vehicleType: 'Open Body', capacity: '20', capacityUnit: 'Ton' },
      { from: 'Pune', to: 'Chennai' },
    ]);
  } finally { await ctx.dispose(); }
});

test('mounted Add keeps existing validation and blocks save until required details exist', async () => {
  const ctx = await setup();
  try {
    await ctx.click('Add New Broker'); await ctx.click('Save Broker');
    assert.equal(ctx.calls.some(([kind]) => kind === 'create'), false); assert.match(ctx.activeModal().textContent, /Company \/ Transporter Name\*Required/);
    await fillRequired(ctx, 'Validated'); await ctx.click('Save Broker'); assert.ok(ctx.calls.some(([kind]) => kind === 'create'));
  } finally { await ctx.dispose(); }
});
