'use strict';

const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

const externalProtocols = new Set(['http:', 'https:', 'mailto:']);

function classifyNavigation(url, { isPackaged, appFilePath }) {
  let target;
  try {
    target = new URL(url);
  } catch (_) {
    return 'blocked';
  }

  if (isPackaged) {
    if (target.protocol === 'file:' && !target.search) {
      const actual = path.resolve(fileURLToPath(target));
      const expected = path.resolve(appFilePath);
      const samePath = process.platform === 'win32'
        ? actual.toLowerCase() === expected.toLowerCase()
        : actual === expected;
      if (samePath) return 'app';
    }
  } else if (
    target.protocol === 'http:' &&
    target.hostname === 'localhost' &&
    target.port === '5173' &&
    target.pathname === '/'
  ) {
    return 'app';
  }

  // Only allow a normalized telephone URI to leave the renderer. This keeps
  // tel: support narrow and prevents arbitrary or parameterized schemes.
  if (target.protocol === 'tel:') {
    return /^tel:\+?[1-9]\d{7,14}$/.test(url) ? 'external' : 'blocked';
  }

  return externalProtocols.has(target.protocol) ? 'external' : 'blocked';
}

function packagedAppUrl(appFilePath) {
  return pathToFileURL(path.resolve(appFilePath)).href;
}

module.exports = { classifyNavigation, packagedAppUrl };
