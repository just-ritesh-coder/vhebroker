import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const textExtensions = new Set(['.js', '.jsx', '.mjs', '.cjs', '.html', '.css', '.json', '.xml', '.java', '.kt', '.gradle', '.properties', '.md', '.txt']);
const ignoredDirectories = new Set(['.git', '.gradle', 'build', 'coverage', 'dist', 'generated', 'node_modules', 'release']);
const mojibakeSignatures = [
  String.fromCodePoint(0x00e2, 0x20ac),
  String.fromCodePoint(0x00e2, 0x2020, 0x2019),
  String.fromCodePoint(0x00c2, 0x00b0),
  String.fromCodePoint(0x00c2, 0x00b7),
  String.fromCodePoint(0x00c3),
  String.fromCodePoint(0x00ef, 0x00bf, 0x00bd),
  String.fromCodePoint(0xfffd),
];

async function collectSourceFiles(directory, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await collectSourceFiles(fullPath, files);
      continue;
    }
    if (!entry.isFile() || !textExtensions.has(path.extname(entry.name).toLowerCase())) continue;
    if (/\.(test|spec)\.[^.]+$/i.test(entry.name) || fullPath.includes(`${path.sep}tests${path.sep}`)) continue;
    files.push(fullPath);
  }
  return files;
}

function removeComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

test('Parties loading state contains a real Unicode ellipsis', async () => {
  const partyPage = await readFile(path.join(projectRoot, 'src/pages/PartyManagement.jsx'), 'utf8');
  assert.ok(partyPage.includes(`Loading parties${String.fromCodePoint(0x2026)}`));
  assert.ok(!partyPage.includes(`Loading parties${String.fromCodePoint(0x00e2, 0x20ac, 0x00a6)}`));
  const appLayout = await readFile(path.join(projectRoot, 'src/layouts/AppLayout.jsx'), 'utf8');
  assert.ok(appLayout.includes(`Loading page${String.fromCodePoint(0x2026)}`));
});

test('application source has no known mojibake signatures', async () => {
  const roots = ['src', 'server', 'electron', 'android'].map((relativePath) => path.join(projectRoot, relativePath));
  const files = (await Promise.all(roots.map((root) => collectSourceFiles(root)))).flat();
  const rootHtml = path.join(projectRoot, 'index.html');
  files.push(rootHtml);

  const findings = [];
  for (const file of files) {
    const source = removeComments(await readFile(file, 'utf8'));
    for (const signature of mojibakeSignatures) {
      if (source.includes(signature)) findings.push(`${path.relative(projectRoot, file)} contains ${JSON.stringify(signature)}`);
    }
  }
  assert.deepEqual(findings, []);
});
