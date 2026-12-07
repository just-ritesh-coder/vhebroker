import { registerPlugin } from '@capacitor/core';
import { isAndroid } from './platform.mjs';

const TOKEN_KEY = 'tbms_auth_token';
const secureSession = registerPlugin('SecureSession');

export function tokenExpiry(token) {
  try {
    const [, payload] = token.split('.');
    const { exp } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return Number.isFinite(exp) && Number.isFinite(exp * 1000) ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

if (isAndroid) localStorage.removeItem(TOKEN_KEY);

const read = async () => isAndroid ? (await secureSession.read()).token ?? null : localStorage.getItem(TOKEN_KEY);

// Keep the compare and clear together so a late response cannot remove a newer login.
let pending = Promise.resolve();
function serialize(operation) {
  const next = pending.then(operation);
  pending = next.catch(() => {});
  return next;
}

export const session = {
  read: () => serialize(read),
  write: (token) => serialize(() => isAndroid ? secureSession.write({ token }) : localStorage.setItem(TOKEN_KEY, token)),
  clear: (expectedToken) => serialize(async () => {
    if (expectedToken !== undefined && await read() !== expectedToken) return false;
    if (isAndroid) await secureSession.clear();
    else localStorage.removeItem(TOKEN_KEY);
    return true;
  }),
};
