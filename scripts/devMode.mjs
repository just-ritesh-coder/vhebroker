import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2];
const local = mode === 'local' || mode === 'local-web';
const api = local ? 'http://localhost:5000/api/v1' : 'https://vhebroker.onrender.com/api/v1';

if (!['preview', 'web-preview', 'local', 'local-web'].includes(mode)) {
  console.error('Usage: node scripts/devMode.mjs <preview|web-preview|local|local-web>');
  process.exit(1);
}

const modeName = {
  preview: 'Electron Preview',
  'web-preview': 'Web Preview',
  local: 'Full Local Development',
  'local-web': 'Full Local Development (Web)',
}[mode];

console.log(`Mode: ${modeName}`);
console.log(`Frontend Source: ${projectRoot}`);
if (mode === 'preview') console.log(`Electron Source: ${path.join(projectRoot, 'electron')}`);
if (local) console.log(`Backend Source: ${path.join(projectRoot, 'server')}`);
console.log(`API: ${api}`);
console.log(`Local Backend: ${local ? 'started from this worktree' : 'not started'}`);

if (!local) {
  console.warn('WARNING: Preview uses the deployed VHE API. Create/Edit/Delete actions may affect live data.');
}
