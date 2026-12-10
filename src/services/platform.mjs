import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';

export const isAndroid = Capacitor.getPlatform() === 'android';
const whatsappEnquiry = isAndroid ? registerPlugin('WhatsAppEnquiry') : null;
const appUpdater = isAndroid ? registerPlugin('AppUpdater') : null;
const ANDROID_PRODUCTION_METADATA_URL = 'https://github.com/just-ritesh-coder/vhebroker-releases/releases/latest/download/android-latest.json';
// Test builds may inject an isolated channel; production always falls back to the stable URL.
export const ANDROID_METADATA_URL = import.meta.env?.VITE_ANDROID_METADATA_URL || ANDROID_PRODUCTION_METADATA_URL;
let updateCheckPromise = null;

export async function getDesktopVersion() {
  return window.appInfo?.getVersion();
}

export async function getAppInfo() {
  return isAndroid ? App.getInfo() : { version: await getDesktopVersion() };
}

export function watchAndroidApp(event, listener) {
  if (!isAndroid) return;
  let active = true;
  const subscription = App.addListener(event, data => {
    if (active) listener(data);
  }).catch(() => null);
  return () => {
    active = false;
    void subscription.then(handle => handle?.remove()).catch(() => {});
  };
}

export function minimizeAndroidApp() {
  return App.minimizeApp();
}

export function watchAndroidUpdateProgress(listener) {
  if (!isAndroid || !appUpdater) return () => {};
  let active = true;
  const subscription = appUpdater.addListener('downloadProgress', data => {
    if (active) listener(data);
  }).catch(() => null);
  return () => { active = false; void subscription.then(handle => handle?.remove()).catch(() => {}); };
}

export async function checkAndroidUpdate() {
  if (!isAndroid || !appUpdater) return { available: false };
  if (!updateCheckPromise) {
    updateCheckPromise = appUpdater.checkForUpdate({ metadataUrl: ANDROID_METADATA_URL }).finally(() => { updateCheckPromise = null; });
  }
  return updateCheckPromise;
}

export async function getAndroidUpdaterVersion() {
  if (!isAndroid || !appUpdater) return null;
  return appUpdater.getInstalledVersion();
}

export async function downloadAndroidUpdate(update) {
  if (!isAndroid || !appUpdater) throw new Error('Android updater is unavailable.');
  return appUpdater.downloadApk(update);
}

export async function cancelAndroidUpdate() {
  if (isAndroid && appUpdater) return appUpdater.cancelDownload();
}

export async function canInstallAndroidPackages() {
  if (!isAndroid || !appUpdater) return false;
  const result = await appUpdater.canInstallPackages();
  return Boolean(result?.allowed);
}

export async function openAndroidInstallSettings() {
  if (isAndroid && appUpdater) return appUpdater.openInstallPermissionSettings();
}

export async function installAndroidUpdate(path) {
  if (isAndroid && appUpdater) return appUpdater.installApk({ path });
}

export async function openWhatsApp(url) {
  if (isAndroid) await whatsappEnquiry.open({ url });
  else window.open(url, '_blank', 'noopener,noreferrer');
}
