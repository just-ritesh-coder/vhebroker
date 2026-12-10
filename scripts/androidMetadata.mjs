import { sign, verify } from 'node:crypto';

export function canonicalAndroidMetadata(metadata) {
  return `${metadata.versionName}\n${metadata.versionCode}\n${metadata.apkUrl}\n${metadata.sha256.toLowerCase()}\n${metadata.size}\n${metadata.releaseNotes}\n${metadata.mandatory}`;
}

export function signAndroidMetadata(metadata, privateKey) {
  return sign(null, Buffer.from(canonicalAndroidMetadata(metadata), 'utf8'), privateKey).toString('base64');
}

export function verifyAndroidMetadata(metadata, signature, publicKey) {
  return verify(null, Buffer.from(canonicalAndroidMetadata(metadata), 'utf8'), publicKey, Buffer.from(signature, 'base64'));
}
