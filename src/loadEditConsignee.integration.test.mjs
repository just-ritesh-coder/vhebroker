import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { validateBody } = require('../server/controllers/loadController');
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const partyOne = { _id: '507f1f77bcf86cd799439001', name: 'Saved Receiver One', contactNumber: '9000000001' };
const partyTwo = { _id: '507f1f77bcf86cd799439002', name: 'Saved Receiver Two', contactNumber: '9000000002' };
const partyThree = { _id: '507f1f77bcf86cd799439003', name: 'Saved Receiver Three', contactNumber: '9000000003' };
const load = {
  _id: '507f1f77bcf86cd799439099',
  from: 'Bhiwandi', to: 'Raichur', lrNumber: 'LR-CONSIGNEE-TEST', loadDate: '2026-12-24',
  status: 'pending_loading', consignors: [], consignees: [], loadingPoints: [], unloadingPoints: [],
  vehicleNumber: '', driverMobile: '', broker: null, brokerSnapshot: {}, ewayBills: [],
};

async function setup() {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/' });
  const previous = new Map();
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle']) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'getComputedStyle' ? dom.window.getComputedStyle.bind(dom.window) : dom.window[key] });
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.__loadEditTestLrPartyService = {
    async list() { return { parties: [partyOne, partyTwo, partyThree] }; },
  };
  globalThis.__loadEditTestLrBrokerService = { async list() { return { brokers: [] }; } };
  const updateCalls = [];
  globalThis.__loadEditTestLoadService = {
    async update(id, payload) { updateCalls.push({ id, payload }); return { ...load, ...payload }; },
  };

  const vite = await createServer({
    root: projectRoot,
    configFile: false,
    optimizeDeps: { noDiscovery: true, entries: [] },
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [{
      name: 'load-edit-test-mocks',
      enforce: 'pre',
      resolveId(source, importer) {
        if (!importer?.endsWith('/src/components/LoadEntryForm.jsx')) return null;
        return ({
          '../services/lrPartyService': '\0load-edit-test-lr-party',
          '../services/lrBrokerService': '\0load-edit-test-lr-broker',
          '../services/loadService': '\0load-edit-test-load-service',
          './Modal': '\0load-edit-test-modal',
          './CityAutocomplete': '\0load-edit-test-city',
        })[source] || null;
      },
      load(id) {
        if (id === '\0load-edit-test-lr-party') return 'export const lrPartyService = globalThis.__loadEditTestLrPartyService;';
        if (id === '\0load-edit-test-lr-broker') return 'export const lrBrokerService = globalThis.__loadEditTestLrBrokerService;';
        if (id === '\0load-edit-test-load-service') return 'export const loadService = globalThis.__loadEditTestLoadService;';
        if (id === '\0load-edit-test-modal') return "import React from 'react'; export default function Modal({ isOpen, title, children }) { return isOpen ? React.createElement('div', { role: 'dialog' }, React.createElement('h2', null, title), children) : null; }";
        if (id === '\0load-edit-test-city') return "import React from 'react'; export default function CityAutocomplete({ id, label, value, onChange }) { return React.createElement('input', { id, 'aria-label': label, value, onChange: (event) => onChange(event.target.value) }); }";
        return null;
      },
    }],
  });

  let LoadEntryForm;
  try {
    ({ default: LoadEntryForm } = await vite.ssrLoadModule('/src/components/LoadEntryForm.jsx'));
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(LoadEntryForm, {
        isOpen: true,
        load,
        onClose() {},
        onUpdated() {},
        showToast() {},
      }));
    });
    return {
      container,
      updateCalls,
      dom,
      async change(selector, value) {
        const input = container.querySelector(selector);
        assert.ok(input, `missing input ${selector}`);
        await act(async () => { Simulate.change(input, { target: { value } }); });
      },
      async clickButton(text) {
        const button = [...container.querySelectorAll('button')].find((item) => item.textContent.trim() === text);
        assert.ok(button, `missing button ${text}`);
        await act(async () => { button.click(); });
      },
      async selectSuggestion(name) {
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 220)); });
        const option = [...container.querySelectorAll('[role="option"]')].find((item) => item.textContent.includes(name));
        assert.ok(option, `missing party suggestion ${name}`);
        await act(async () => { option.click(); });
      },
      async save() {
        const button = [...container.querySelectorAll('button')].find((item) => item.textContent.trim() === 'Save Changes');
        assert.ok(button, 'missing Save Changes button');
        await act(async () => { button.click(); });
      },
      async dispose() {
        await act(async () => root.unmount());
        await vite.close();
        dom.window.close();
        for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
        delete globalThis.IS_REACT_ACT_ENVIRONMENT;
        delete globalThis.__loadEditTestLrPartyService;
        delete globalThis.__loadEditTestLrBrokerService;
        delete globalThis.__loadEditTestLoadService;
      },
    };
  } catch (error) {
    await vite.close();
    dom.window.close();
    for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    delete globalThis.__loadEditTestLrPartyService;
    delete globalThis.__loadEditTestLrBrokerService;
    delete globalThis.__loadEditTestLoadService;
    throw error;
  }
}

test('Load Edit saves LRParty selections as snapshots independently across multiple rows', async () => {
  const ctx = await setup();
  try {
    const firstInput = '#load-entry-consignee-1';
    await ctx.change(firstInput, partyOne.name);
    await ctx.selectSuggestion(partyOne.name);
    await ctx.save();
    assert.equal(ctx.updateCalls[0].payload.consignees[0].party, null, 'LRParty IDs must never be sent as Party references');

    const addPartyButtons = [...ctx.container.querySelectorAll('button')].filter((button) => button.textContent.trim() === '+ Add Party');
    assert.equal(addPartyButtons.length, 2, 'Consignor and Consignee each expose Add Party');
    await act(async () => { addPartyButtons[1].click(); });
    await ctx.change('#load-entry-consignee-2', partyTwo.name);
    await ctx.selectSuggestion(partyTwo.name);

    await ctx.change(firstInput, 'Manual Receiver One');
    await ctx.save();
    const manualPayload = ctx.updateCalls[1].payload;
    assert.deepEqual(manualPayload.consignees, [
      { party: null, name: 'Manual Receiver One', contactNumber: partyOne.contactNumber },
      { party: null, name: partyTwo.name, contactNumber: partyTwo.contactNumber },
    ], 'manual edit clears only the changed Consignee ID');
    assert.deepEqual(manualPayload.consignee, manualPayload.consignees[0], 'legacy singular Consignee mirrors the first row');
    assert.deepEqual(validateBody(manualPayload, true), {}, 'backend schema accepts the manual party:null entry');

    await ctx.change(firstInput, partyThree.name);
    await ctx.selectSuggestion(partyThree.name);
    await ctx.save();
    const restoredPayload = ctx.updateCalls[2].payload;
    assert.equal(restoredPayload.consignees[0].party, null, 'reselection retains snapshot semantics');
    assert.equal(restoredPayload.consignees[1].party, null, 'editing row one does not alter row two');
    assert.equal(restoredPayload.consignees[0].name, partyThree.name);
    assert.equal(restoredPayload.consignees[1].name, partyTwo.name);
    await ctx.change('#load-entry-consignor-1', partyOne.name);
    await ctx.selectSuggestion(partyOne.name);
    await ctx.change('#load-entry-lr-broker-name', 'Manual Broker');
    await ctx.change('#load-entry-memo', 'EDITED-MEMO');
    await ctx.save();
    const edited = ctx.updateCalls[3].payload;
    assert.deepEqual(edited.consignors[0], { party: null, name: partyOne.name, contactNumber: partyOne.contactNumber });
    assert.deepEqual(edited.lrBroker, { name: 'Manual Broker', contactNumber: '' });
    assert.equal(edited.memoNumber, 'EDITED-MEMO');
    assert.deepEqual(edited.consignees, restoredPayload.consignees);
    assert.deepEqual(validateBody(edited, true), {});
  } finally {
    await ctx.dispose();
  }
});
