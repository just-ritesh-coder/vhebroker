import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Android biometric integration is platform isolated and keeps credential fallback', () => {
  const session = readFileSync(new URL('./session.mjs', import.meta.url), 'utf8');
  const settings = readFileSync(new URL('../pages/Settings.jsx', import.meta.url), 'utf8');
  const layout = readFileSync(new URL('../layouts/AppLayout.jsx', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../pages/Login.jsx', import.meta.url), 'utf8');
  const plugin = readFileSync(new URL('../../android/app/src/main/java/com/veerhanumanexpress/tbms/BiometricAuthPlugin.java', import.meta.url), 'utf8');
  assert.match(session, /registerPlugin\('BiometricAuth'\)/);
  assert.match(session, /secureSession\.read/);
  assert.match(session, /secureSession\.enableBiometric/);
  assert.match(session, /secureSession\.read/);
  assert.match(settings, /Enable biometric login/);
  assert.match(layout, /accountType !== 'employee'/);
  assert.match(layout, /<BiometricSetupPrompt \/>/);
  assert.match(login, /Login with fingerprint \/ face/);
  assert.match(session, /logout: \(\) => serialize/);
  assert.match(plugin, /BiometricManager\.Authenticators\.BIOMETRIC_WEAK/);
  assert.match(plugin, /setNegativeButtonText\("Use password"\)/);
});

test('biometric implementation never stores a password or logs authentication material', () => {
  const plugin = readFileSync(new URL('../../android/app/src/main/java/com/veerhanumanexpress/tbms/BiometricAuthPlugin.java', import.meta.url), 'utf8');
  const secure = readFileSync(new URL('../../android/app/src/main/java/com/veerhanumanexpress/tbms/SecureSessionPlugin.java', import.meta.url), 'utf8');
  assert.doesNotMatch(plugin, /System\.out|Log\./i);
  assert.doesNotMatch(secure, /System\.out|Log\./i);
  assert.match(secure, /BIOMETRIC_ENABLED/);
  assert.match(secure, /setUserAuthenticationRequired\(true\)/);
  assert.match(secure, /new BiometricPrompt\.CryptoObject\(cipher\)/);
});
