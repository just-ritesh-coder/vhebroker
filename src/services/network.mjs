import { Network } from '@capacitor/network';
import { isAndroid } from './platform.mjs';

export async function getOnline() {
  if (isAndroid) {
    try {
      return (await Network.getStatus()).connected;
    } catch {
      // HTTP errors still surface if the plugin is unavailable.
    }
  }
  return navigator.onLine;
}

export function watchOnline(listener) {
  if (isAndroid) {
    let active = true;
    const handle = Network.addListener('networkStatusChange', ({ connected }) => {
      if (active) listener(connected);
    }).catch(() => null);
    return () => {
      active = false;
      void handle.then(subscription => subscription?.remove()).catch(() => {});
    };
  }
  const update = () => listener(navigator.onLine);
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  return () => {
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  };
}
