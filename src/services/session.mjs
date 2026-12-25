import { registerPlugin } from '@capacitor/core';
import { isAndroid } from './platform.mjs';

const TOKEN_KEY = 'tbms_auth_token';
const secureSession = registerPlugin('SecureSession');
const biometricAuth = registerPlugin('BiometricAuth');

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

let biometricUnlocked = false;
let unlockedToken = null;

const read = async () => {
  if (!isAndroid) return localStorage.getItem(TOKEN_KEY);
  const { enabled } = await secureSession.biometricEnabled();
  if (enabled && biometricUnlocked && unlockedToken) return unlockedToken;
  // SecureSession.read performs the CryptoObject-backed biometric prompt.
  // No token is returned until the authenticated Cipher decrypts it.
  const token = (await secureSession.read()).token ?? null;
  if (enabled && token) biometricUnlocked = true;
  unlockedToken = token;
  return token;
};

// Keep the compare and clear together so a late response cannot remove a newer login.
let pending = Promise.resolve();
function serialize(operation) {
  const next = pending.then(operation);
  pending = next.catch(() => {});
  return next;
}

export const session = {
  read: () => serialize(read),
  write: (token) => serialize(async () => {
    if (isAndroid) {
      await secureSession.write({ token });
      biometricUnlocked = true;
      unlockedToken = token;
    } else localStorage.setItem(TOKEN_KEY, token);
  }),
  clear: (expectedToken) => serialize(async () => {
    if (expectedToken !== undefined && await read() !== expectedToken) return false;
    if (isAndroid) { await secureSession.clear(); biometricUnlocked = false; unlockedToken = null; }
    else localStorage.removeItem(TOKEN_KEY);
    return true;
  }),
  logout: () => serialize(async () => {
    if (!isAndroid) {
      localStorage.removeItem(TOKEN_KEY);
      return true;
    }
    const { enabled } = await secureSession.biometricEnabled();
    if (enabled) {
      biometricUnlocked = false;
      unlockedToken = null;
      return true;
    }
    await secureSession.clear();
    biometricUnlocked = false;
    unlockedToken = null;
    return true;
  }),
  enableBiometric: () => serialize(async () => {
    if (!isAndroid) return false;
    const result = await secureSession.enableBiometric();
    biometricUnlocked = true;
    unlockedToken = result?.token ?? unlockedToken;
    return true;
  }),
  disableBiometric: () => serialize(async () => {
    if (isAndroid) await secureSession.disableBiometric({ token: unlockedToken });
    biometricUnlocked = true;
    unlockedToken = null;
    return true;
  }),
  biometricStatus: () => isAndroid ? biometricAuth.availability() : Promise.resolve({ available: false, status: 'NOT_ANDROID' }),
  biometricEnabled: async () => isAndroid ? Boolean((await secureSession.biometricEnabled()).enabled) : false,
  lock: () => { biometricUnlocked = false; unlockedToken = null; },
};
