import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createPublicKey } from 'node:crypto';
import { signAndroidMetadata, verifyAndroidMetadata } from './androidMetadata.mjs';

test('Android metadata accepts a valid Ed25519 signature', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const metadata = { versionName: '1.1.1', versionCode: 5, apkUrl: 'https://github.com/example/app.apk', sha256: 'a'.repeat(64), size: 10, releaseNotes: 'Fixes', mandatory: false };
  assert.equal(verifyAndroidMetadata(metadata, signAndroidMetadata(metadata, privateKey), publicKey), true);
});

test('Android metadata rejects invalid signatures and tampering', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const metadata = { versionName: '1.1.1', versionCode: 5, apkUrl: 'https://github.com/example/app.apk', sha256: 'b'.repeat(64), size: 20, releaseNotes: 'Fixes', mandatory: false };
  const signature = signAndroidMetadata(metadata, privateKey);
  assert.equal(verifyAndroidMetadata(metadata, signature, createPublicKey(privateKey)), true);
  assert.equal(verifyAndroidMetadata({ ...metadata, size: 21 }, signature, publicKey), false);
  assert.equal(verifyAndroidMetadata(metadata, `${signature.slice(0, -2)}aa`, publicKey), false);
});
