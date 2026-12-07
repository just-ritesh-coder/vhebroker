import assert from 'node:assert/strict';
import test from 'node:test';

const whatsappUrl = 'https://wa.me/919876543210?text=Enquiry';

test('keeps the desktop IPC bridge and external window behavior', async (t) => {
  const open = t.mock.fn();
  globalThis.window = { appInfo: { getVersion: async () => '1.0.4' }, open };
  t.after(() => { delete globalThis.window; });

  const { isAndroid, getDesktopVersion, openWhatsApp } = await import('./platform.mjs');
  assert.equal(isAndroid, false);
  assert.equal(await getDesktopVersion(), '1.0.4');
  await openWhatsApp(whatsappUrl);
  assert.deepEqual(open.mock.calls[0].arguments, [whatsappUrl, '_blank', 'noopener,noreferrer']);
});

test('does not navigate the WebView when the native Android link handler is unavailable', async (t) => {
  const assign = t.mock.fn();
  globalThis.window = { location: { assign } };
  globalThis.androidBridge = {};
  t.after(() => {
    delete globalThis.androidBridge;
    delete globalThis.window;
  });

  const { isAndroid, getDesktopVersion, openWhatsApp } = await import('./platform.mjs?android');
  assert.equal(isAndroid, true);
  assert.equal(await getDesktopVersion(), undefined);
  await assert.rejects(openWhatsApp(whatsappUrl));
  assert.equal(assign.mock.callCount(), 0);
});
