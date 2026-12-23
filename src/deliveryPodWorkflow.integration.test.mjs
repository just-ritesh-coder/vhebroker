import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createServer } from 'vite';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function testPlugin() {
  return {
    name: 'delivery-pod-test-stubs',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === '../layouts/AppLayout' && importer?.endsWith('/src/pages/LoadManagementWorkflow.jsx')) return '\0delivery-test-toast';
      if (source === '../context/AuthContext' && importer?.endsWith('/src/pages/LoadManagementWorkflow.jsx')) return '\0delivery-test-auth';
      if (source === '../components/LoadEntryForm' && importer?.endsWith('/src/pages/LoadManagementWorkflow.jsx')) return '\0delivery-test-load-form';
      return null;
    },
    load(id) {
      if (id === '\0delivery-test-toast') return "import React from 'react'; export const ToastContext = React.createContext((...args) => globalThis.__deliveryTestToasts?.push(args));";
      if (id === '\0delivery-test-auth') return "export function useAuth() { return { accountType: globalThis.__deliveryTestAccountType || 'employee' }; }";
      if (id === '\0delivery-test-load-form') return 'export default function LoadEntryForm() { return null; }';
      return null;
    },
  };
}

async function setup() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  const previous = new Map();
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle']) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'getComputedStyle' ? dom.window.getComputedStyle.bind(dom.window) : dom.window[key] });
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const vite = await createServer({ root: projectRoot, configFile: false, plugins: [testPlugin()], optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  let LoadManagementWorkflow; let loadService;
  try {
    [{ default: LoadManagementWorkflow }, { loadService }] = await Promise.all([vite.ssrLoadModule('/src/pages/LoadManagementWorkflow.jsx'), vite.ssrLoadModule('/src/services/loadService.js')]);
  } catch (error) {
    await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    throw error;
  }
  const original = { ...loadService };
  function mount() {
    const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
    return { container, dom, loadService,
      async render() { await act(async () => { root.render(React.createElement(LoadManagementWorkflow)); await Promise.resolve(); }); },
      async click(label) { const button = [...container.querySelectorAll('button')].find((item) => item.textContent.trim() === label); assert.ok(button, `button ${label} exists`); await act(async () => { button.click(); await new Promise((resolve) => setTimeout(resolve, 0)); }); },
      async dispose() { await act(async () => { root.unmount(); }); container.remove(); },
    };
  }
  return { loadService, mount, async dispose() {
    Object.assign(loadService, original); await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
    delete globalThis.IS_REACT_ACT_ENVIRONMENT; delete globalThis.__deliveryTestToasts; delete globalThis.__deliveryTestAccountType;
  } };
}

const initialLoad = { _id: 'load-684', lrNumber: 'BWD2627-684', status: 'in_transit', from: 'A', to: 'B' };
function mockLoadService(ctx, options = {}) {
  let current = { ...initialLoad }; const calls = []; const toasts = [];
  globalThis.__deliveryTestToasts = toasts;
  ctx.loadService.stats = async () => ({});
  ctx.loadService.list = async ({ status } = {}) => {
    const show = status === 'completed' ? current.status === 'completed' : current.status !== 'completed';
    return { results: show ? [current] : [], total: show ? 1 : 0, pages: 1 };
  };
  ctx.loadService.markDelivered = async (id) => {
    calls.push(['mark', id]);
    if (options.markDelivered) return options.markDelivered(id, current);
    current = { ...current, status: 'completed', unloadedAt: '2026-12-23T00:00:00.000Z' }; return current;
  };
  ctx.loadService.getById = async () => current;
  ctx.loadService.uploadPod = async (id, file) => { calls.push(['upload', id, file]); if (options.uploadPod) return options.uploadPod(id, file); return { id, originalFilename: file.name }; };
  return { current: () => current, calls, toasts };
}

async function openPodStep(ctx) {
  await ctx.click('Delivery');
  assert.equal(ctx.container.textContent.includes('Proof of Delivery'), false);
  await ctx.click('Continue to POD');
  assert.match(ctx.container.textContent, /Proof of Delivery/);
}
async function chooseFile(ctx, name = 'proof.pdf') {
  const input = ctx.container.querySelector('input[type="file"]'); assert.ok(input);
  const file = new ctx.dom.window.File(['mock-pod'], name, { type: 'application/pdf' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(async () => { input.dispatchEvent(new ctx.dom.window.Event('change', { bubbles: true })); });
  return file;
}

test('mounted Delivery -> POD -> Complete workflow', async (t) => {
  const suite = await setup();
  try {
    await t.test('Delivery and opening POD step do not complete or upload; cancel leaves Load active', async () => {
      const ctx = suite.mount(); const state = mockLoadService(ctx);
      try {
        await ctx.render(); await ctx.click('Delivery');
        assert.deepEqual(state.calls, []);
        await ctx.click('Continue to POD');
        assert.deepEqual(state.calls, []);
        await ctx.click('Back'); await ctx.click('Cancel');
        assert.deepEqual(state.calls, []); assert.equal(state.current().status, 'in_transit');
      } finally { await ctx.dispose(); }
    });

    await t.test('selecting files stages them only; cancel makes no API calls', async () => {
      const ctx = suite.mount(); const state = mockLoadService(ctx);
      try {
        await ctx.render(); await openPodStep(ctx); await chooseFile(ctx);
        assert.match(ctx.container.textContent, /proof\.pdf/); assert.deepEqual(state.calls, []);
        await ctx.click('Back'); await ctx.click('Cancel'); assert.deepEqual(state.calls, []); assert.equal(state.current().status, 'in_transit');
      } finally { await ctx.dispose(); }
    });

    await t.test('Complete Without POD calls delivery once and does not upload', async () => {
      const ctx = suite.mount(); const state = mockLoadService(ctx);
      try {
        await ctx.render(); await openPodStep(ctx); await ctx.click('Complete Without POD');
        assert.equal(state.current().status, 'completed'); assert.deepEqual(state.calls.map(([name]) => name), ['mark']);
        assert.equal(ctx.container.querySelectorAll('tbody tr').length, 0);
      } finally { await ctx.dispose(); }
    });

    await t.test('with POD, delivery succeeds before existing POD uploader; completed Load leaves Active Loads', async () => {
      const ctx = suite.mount(); const state = mockLoadService(ctx); let markResolved = false;
      ctx.loadService.markDelivered = async (id) => { state.calls.push(['mark', id]); await new Promise((resolve) => setTimeout(resolve, 0)); markResolved = true; state.current().status = 'completed'; return state.current(); };
      const originalUpload = ctx.loadService.uploadPod;
      ctx.loadService.uploadPod = async (id, file) => { assert.equal(markResolved, true); return originalUpload(id, file); };
      try {
        await ctx.render(); await openPodStep(ctx); const file = await chooseFile(ctx);
        assert.deepEqual(state.calls, []); await ctx.click('Complete Delivery');
        assert.equal(state.current().status, 'completed'); assert.deepEqual(state.calls.map(([name]) => name), ['mark', 'upload']);
        assert.equal(state.calls[1][2], file); assert.equal(ctx.container.querySelectorAll('tbody tr').length, 0);
        assert.ok(state.toasts.some(([message]) => String(message).includes('POD uploaded successfully')));
      } finally { await ctx.dispose(); }
    });

    await t.test('markDelivered failure does not upload or remove active Load', async () => {
      const ctx = suite.mount(); const state = mockLoadService(ctx, { markDelivered: async () => { throw new Error('delivery failed'); } });
      try {
        await ctx.render(); await openPodStep(ctx); await chooseFile(ctx); await ctx.click('Complete Delivery');
        assert.equal(state.current().status, 'in_transit'); assert.deepEqual(state.calls.map(([name]) => name), ['mark']);
        assert.equal(ctx.container.querySelectorAll('tbody tr').length, 1);
      } finally { await ctx.dispose(); }
    });

    await t.test('POD failure keeps delivery completed and later upload from Delivered Load Details works', async () => {
      const ctx = suite.mount(); const state = mockLoadService(ctx, { uploadPod: async () => { throw new Error('mock POD failure'); } });
      try {
        await ctx.render(); await openPodStep(ctx); await chooseFile(ctx); await ctx.click('Complete Delivery');
        assert.equal(state.current().status, 'completed');
        assert.ok(state.toasts.some(([message]) => /Delivery completed, but POD upload failed.*Load Details.*mock POD failure/.test(String(message))));
        await ctx.click('Delivered Register'); await ctx.click('View');
        const input = ctx.container.querySelector('#pod-documents-heading')?.parentElement?.querySelector('input[type="file"]'); assert.ok(input, 'later upload is shown for completed Load Details');
        ctx.loadService.uploadPod = async (id, file) => { state.calls.push(['later-upload', id, file]); return {}; };
        const file = await chooseFile(ctx, 'later.pdf');
        await act(async () => { input.dispatchEvent(new ctx.dom.window.Event('change', { bubbles: true })); await new Promise((resolve) => setTimeout(resolve, 0)); });
        assert.ok(state.calls.some(([name]) => name === 'later-upload'));
        assert.equal(file.name, 'later.pdf');
      } finally { await ctx.dispose(); }
    });
  } finally { await suite.dispose(); }
});
