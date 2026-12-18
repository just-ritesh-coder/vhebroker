'use strict';

const { spawn } = require('node:child_process');
const electronExecutable = require('electron');

const env = { ...process.env, NODE_ENV: 'development' };
delete env.ELECTRON_RUN_AS_NODE;

const args = process.argv.length > 2 ? process.argv.slice(2) : ['.'];
console.log('[Electron] Launching development app from this worktree at http://localhost:5173.');
const child = spawn(electronExecutable, args, { env, stdio: 'inherit' });

child.on('error', (error) => {
  console.error('[Electron] Failed to start:', error.message);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1);
});
