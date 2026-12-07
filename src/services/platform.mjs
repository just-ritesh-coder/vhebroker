import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';

export const isAndroid = Capacitor.getPlatform() === 'android';
const whatsappEnquiry = isAndroid ? registerPlugin('WhatsAppEnquiry') : null;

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

export async function openWhatsApp(url) {
  if (isAndroid) await whatsappEnquiry.open({ url });
  else window.open(url, '_blank', 'noopener,noreferrer');
}
