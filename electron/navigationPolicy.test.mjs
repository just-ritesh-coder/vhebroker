import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { classifyNavigation, packagedAppUrl } = require('./navigationPolicy.js');
const appFilePath = path.resolve('dist/index.html');

test('development navigation only trusts the local Vite app origin', () => {
  const options = { isPackaged: false, appFilePath };
  assert.equal(classifyNavigation('http://localhost:5173/#/loads', options), 'app');
  assert.equal(classifyNavigation('https://example.com', options), 'external');
  assert.equal(classifyNavigation('tel:9876543210', options), 'external');
  assert.equal(classifyNavigation('tel:+919876543210', options), 'external');
  assert.equal(classifyNavigation('tel:987-654-3210', options), 'blocked');
  assert.equal(classifyNavigation('tel:9876543210?body=unsafe', options), 'blocked');
  assert.equal(classifyNavigation('http://localhost:5173.evil.example/', options), 'blocked');
  assert.equal(classifyNavigation('file:///C:/secret.txt', options), 'blocked');
  assert.equal(classifyNavigation('javascript:alert(1)', options), 'blocked');
});

test('packaged navigation only trusts the bundled index file and hash routes', () => {
  const options = { isPackaged: true, appFilePath };
  const trustedUrl = packagedAppUrl(appFilePath);
  assert.equal(classifyNavigation(`${trustedUrl}#/loads`, options), 'app');
  assert.equal(classifyNavigation(packagedAppUrl(path.resolve('dist/other.html')), options), 'blocked');
  assert.equal(classifyNavigation('https://example.com', options), 'external');
});
