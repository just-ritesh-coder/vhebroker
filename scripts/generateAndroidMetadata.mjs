#!/usr/bin/env node
import { createHash, createPrivateKey, createPublicKey } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { signAndroidMetadata, verifyAndroidMetadata } from './androidMetadata.mjs';

const args = process.argv.slice(2);
const value = (name, fallback = '') => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const has = (name) => args.includes(name);
const apk = value('--apk');
const apkUrl = value('--apk-url');
const output = value('--output', 'android-latest.json');
const privateKeyPath = value('--private-key', join(process.env.LOCALAPPDATA || '', 'Veer Hanuman Express', 'AndroidSigning', 'android-update-metadata-private.pem'));
const notes = value('--release-notes', '');
const notesFile = value('--release-notes-file', '');
const mandatory = has('--mandatory');
const dryRun = has('--dry-run');
if (!apk || !apkUrl || !existsSync(apk) || !existsSync(privateKeyPath) || !/^https:\/\//i.test(apkUrl)) {
  throw new Error('Usage: node scripts/generateAndroidMetadata.mjs --apk <signed.apk> --apk-url <https-url> [--private-key <pem>] [--release-notes <text>|--release-notes-file <file>] [--mandatory] [--dry-run]');
}

function findAapt2() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
  const buildTools = join(sdk, 'build-tools');
  const versions = existsSync(buildTools) ? readdirSync(buildTools).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })) : [];
  const candidate = versions.map((version) => join(buildTools, version, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2')).find(existsSync);
  if (!candidate) throw new Error('Android SDK build-tools aapt2 was not found.');
  return candidate;
}

const badging = execFileSync(findAapt2(), ['dump', 'badging', apk], { encoding: 'utf8' });
const packageMatch = badging.match(/^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'/m);
if (!packageMatch || packageMatch[1] !== 'com.veerhanumanexpress.tbms') throw new Error('APK application ID or version metadata is invalid.');
const versionCode = Number(packageMatch[2]);
if (!Number.isSafeInteger(versionCode) || versionCode <= 0) throw new Error('APK versionCode is invalid.');
const bytes = readFileSync(apk);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const releaseNotes = notesFile ? readFileSync(notesFile, 'utf8').trim() : notes;
const size = statSync(apk).size;
const metadata = {
  versionName: packageMatch[3], versionCode, apkUrl, sha256, size,
  releaseNotes, mandatory,
};
const privateKey = createPrivateKey(readFileSync(privateKeyPath));
const signature = signAndroidMetadata(metadata, privateKey);
const signed = { ...metadata, signature };
const publicKey = createPublicKey(privateKey);
if (!verifyAndroidMetadata(metadata, signature, publicKey)) throw new Error('Generated metadata signature did not verify.');
const serialized = `${JSON.stringify(signed, null, 2)}\n`;
if (dryRun) console.log(serialized); else writeFileSync(output, serialized, { flag: 'wx' });
console.error(`Verified Android metadata: ${metadata.versionName} (${versionCode}), ${size} bytes, SHA-256 ${sha256}`);
