import test from 'node:test';
import assert from 'node:assert/strict';
import { ANDROID_PRODUCTION_API_BASE_URL, resolveAndroidApiBaseUrl } from './apiOrigin.mjs';

test('Android production builds retain the fixed production API origin', () => {
  assert.equal(resolveAndroidApiBaseUrl({ MODE: 'android-production' }), ANDROID_PRODUCTION_API_BASE_URL);
  assert.equal(resolveAndroidApiBaseUrl({ MODE: 'android-production', VITE_ANDROID_API_BASE_URL: ANDROID_PRODUCTION_API_BASE_URL }), ANDROID_PRODUCTION_API_BASE_URL);
});

test('Android development builds require an explicit non-production API origin', () => {
  assert.equal(resolveAndroidApiBaseUrl({ MODE: 'android-development', VITE_ANDROID_API_BASE_URL: 'http://10.0.2.2:5000/api/v1' }), 'http://10.0.2.2:5000/api/v1');
  assert.throws(() => resolveAndroidApiBaseUrl({ MODE: 'android-development' }), /VITE_ANDROID_API_BASE_URL is required/);
  assert.throws(() => resolveAndroidApiBaseUrl({ MODE: 'android-development', VITE_ANDROID_API_BASE_URL: ANDROID_PRODUCTION_API_BASE_URL }), /must not target the production API/);
});

test('API origin validation rejects credentials and malformed paths', () => {
  assert.throws(() => resolveAndroidApiBaseUrl({ MODE: 'android-development', VITE_ANDROID_API_BASE_URL: 'http://user:pass@10.0.2.2:5000/api/v1' }), /without credentials/);
  assert.throws(() => resolveAndroidApiBaseUrl({ MODE: 'android-development', VITE_ANDROID_API_BASE_URL: 'http://10.0.2.2:5000/backend' }), /ending in \/api\/v1/);
});
