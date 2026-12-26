import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const packageLock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
const androidBuild = readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8');

test('v1.1.21 version metadata is consistent and Android code advances from v1.1.20', () => {
  assert.equal(packageJson.version, '1.1.21');
  assert.equal(packageLock.version, '1.1.21');
  assert.equal(packageLock.packages[''].version, '1.1.21');
  assert.match(androidBuild, /versionCode\s+24/);
  assert.match(androidBuild, /versionName = .*package\.json.*version/);
});
