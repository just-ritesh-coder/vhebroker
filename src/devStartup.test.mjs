import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const rootPackage = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const server = readFileSync(new URL('../server/server.js', import.meta.url), 'utf8');
const serverPackage = JSON.parse(readFileSync(new URL('../server/package.json', import.meta.url), 'utf8'));
const vite = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
const electron = readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
const runner = readFileSync(new URL('../electron/launch-dev.js', import.meta.url), 'utf8');
const devMode = readFileSync(new URL('../scripts/devMode.mjs', import.meta.url), 'utf8');
const envExample = readFileSync(new URL('../server/.env.example', import.meta.url), 'utf8');

test('preview commands start Vite and Electron without starting Express or requiring MongoDB', () => {
  assert.match(rootPackage.scripts.dev, /scripts\/devMode\.mjs preview.*concurrently --kill-others/);
  assert.match(rootPackage.scripts.dev, /npm run dev:vite.*npm run dev:electron/);
  assert.doesNotMatch(rootPackage.scripts.dev, /dev:server|MONGODB_URI/);
  assert.match(rootPackage.scripts['dev:web'], /scripts\/devMode\.mjs web-preview.*npm run dev:vite/);
  assert.doesNotMatch(rootPackage.scripts['dev:web'], /dev:server/);
  assert.equal(rootPackage.scripts['dev:vite'], 'cross-env VITE_API_BASE_URL=https://vhebroker.onrender.com/api/v1 vite');
  assert.match(rootPackage.scripts['dev:electron'], /wait-on --timeout 60000 http:\/\/localhost:5173/);
  assert.doesNotMatch(rootPackage.scripts['dev:electron'], /5000|health/);
  assert.match(devMode, /Mode: \$\{modeName\}/);
  assert.match(devMode, /Electron Source: \$\{path\.join\(projectRoot, 'electron'\)\}/);
  assert.match(devMode, /Local Backend: \$\{local \? 'started from this worktree' : 'not started'\}/);
  assert.match(devMode, /Preview uses the deployed VHE API\. Create\/Edit\/Delete actions may affect live data\./);
});

test('full-local commands start the guarded backend and use localhost API', () => {
  assert.match(rootPackage.scripts['dev:local'], /scripts\/devMode\.mjs local.*concurrently --kill-others/);
  assert.match(rootPackage.scripts['dev:local'], /dev:server.*dev:vite:local.*dev:electron:local/);
  assert.match(rootPackage.scripts['dev:local:web'], /scripts\/devMode\.mjs local-web.*dev:server.*dev:vite:local/);
  assert.doesNotMatch(rootPackage.scripts['dev:local:web'], /dev:electron/);
  assert.match(rootPackage.scripts['dev:server'], /VHE_LOCAL_DEV=true.*CORS_ORIGIN=http:\/\/localhost:5173,http:\/\/127\.0\.0\.1:5173.*npm --prefix server run dev/);
  assert.match(serverPackage.scripts.dev, /nodemon --exitcrash server\.js/);
  assert.equal(rootPackage.scripts['dev:vite:local'], 'cross-env VITE_API_BASE_URL=http://localhost:5000/api/v1 vite');
  assert.match(rootPackage.scripts['dev:electron:local'], /wait-on --timeout 60000 http-get:\/\/localhost:5000\/api\/v1\/health http:\/\/localhost:5173/);
});

test('local startup checks backend health and relies on strict configured ports', () => {
  assert.match(server, /app\.listen\(PORT/);
  assert.match(server, /Port \$\{PORT\} is already in use/);
  assert.match(vite, /port: 5173/);
  assert.match(vite, /strictPort: true/);
  assert.match(server, /Health check available at: http:\/\/localhost:\$\{PORT\}\/api\/v1\/health/);
  assert.match(rootPackage.scripts['dev:electron'], /--timeout 60000/);
});

test('development startup identifies current worktree sources and separates preview from local API', () => {
  assert.match(devMode, /path\.resolve\(path\.dirname\(fileURLToPath\(import\.meta\.url\)\), '\.\.'\)/);
  assert.match(devMode, /Frontend Source: \$\{projectRoot\}/);
  assert.match(devMode, /Backend Source: \$\{path\.join\(projectRoot, 'server'\)\}/);
  assert.match(devMode, /Electron Source: \$\{path\.join\(projectRoot, 'electron'\)\}/);
  assert.match(server, /const projectRoot = path\.resolve\(__dirname, '\.\.'\)/);
  assert.match(server, /\[VHE Development\] Worktree:/);
  assert.match(server, /\[VHE Development\] Backend Source: \$\{__dirname\}/);
  assert.match(server, /\[VHE Development\] Frontend Source: \$\{projectRoot\}/);
  assert.match(server, /\[VHE Development\] Backend URL: http:\/\/localhost:\$\{PORT\}/);
  assert.match(server, /\[VHE Development\] Frontend URL: http:\/\/localhost:5173/);
  assert.match(server, /\[VHE Development\] Database: \$\{database\}/);
  assert.match(server, /unconfigured\/offline/);
  assert.match(rootPackage.scripts.dev, /--kill-others/);
  assert.match(rootPackage.scripts['dev:local'], /--kill-others/);
  assert.doesNotMatch(
    [JSON.stringify(rootPackage.scripts), server, vite, electron, runner, devMode].join('\n'),
    /vhebroker-v1\.1\.10|C:\\\\Users\\\\Ritesh\\\\OneDrive\\\\Desktop\\\\All Projects\\\\vhebroker\\\\server/i
  );
});

test('local backend startup refuses remote BMS and VHE-Q databases', () => {
  assert.match(rootPackage.scripts['dev:server'], /VHE_LOCAL_DEV=true/);
  assert.match(server, /for \(const key of \['MONGODB_URI', 'VHEQ_MONGODB_URI'\]\)/);
  assert.match(server, /validateLocalDatabaseUri/);
  assert.match(server, /allowApprovedAtlas: key === 'MONGODB_URI'/);
  assert.match(server, /VHE_LOCAL_DEV === 'true' && !String\(process\.env\.JWT_SECRET \|\| ''\)\.trim\(\)/);
  assert.match(server, /local-development-only-replace-this-secret-123456/);
  assert.match(envExample, /MONGODB_URI=mongodb:\/\/127\.0\.0\.1:27017\/vhe_tbms_dev/);
  assert.match(envExample, /local-development-only-replace-this-secret/);
});

test('local backend refuses an inherited remote database URI without printing it or connecting', () => {
  const sentinel = 'do-not-print-this-synthetic-secret';
  const result = spawnSync(process.execPath, ['server.js'], {
    cwd: new URL('../server/', import.meta.url),
    encoding: 'utf8',
    timeout: 5000,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      VHE_LOCAL_DEV: 'true',
      PORT: '5000',
      JWT_SECRET: 'synthetic-local-test-secret-long-enough-123456',
      MONGODB_URI: `mongodb+srv://synthetic:${sentinel}@production.example.invalid/test`,
      VHEQ_MONGODB_URI: '',
    },
  });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  assert.notEqual(result.status, 0);
  assert.match(output, /MONGODB_URI: MongoDB URI rejected during local development/);
  assert.doesNotMatch(output, new RegExp(sentinel));
  assert.doesNotMatch(output, /Attempting to connect to database/);
});

test('production Electron loading remains bundled and development launch does not kill unrelated processes', () => {
  assert.match(electron, /if \(!app\.isPackaged && process\.env\.NODE_ENV === 'development'\)/);
  assert.match(electron, /win\.loadFile\(path\.join\(__dirname, '\.\.\/dist\/index\.html'\)\)/);
  assert.match(runner, /spawn\(electronExecutable, args, \{ env, stdio: 'inherit' \}\)/);
  assert.doesNotMatch(runner, /taskkill|pkill|killall|Get-Process/);
});

test('build, test, Android, and release scripts keep their existing commands', () => {
  assert.equal(rootPackage.scripts.test, 'node --test');
  assert.equal(rootPackage.scripts.build, 'vite build');
  assert.match(rootPackage.scripts.dist, /electron-builder --win --publish never/);
  assert.match(rootPackage.scripts.release, /electron-builder --win --publish always/);
  assert.equal(rootPackage.scripts['android:build'], 'vite build --mode android-production --outDir dist-android');
  assert.equal(rootPackage.scripts['android:build:dev'], 'vite build --mode android-development --outDir dist-android');
  assert.equal(rootPackage.scripts['android:sync'], 'npm run android:build && cap sync android');
  assert.equal(rootPackage.scripts['android:sync:dev'], 'npm run android:build:dev && cap sync android');
  assert.equal(rootPackage.scripts['android:open'], 'cap open android');
  assert.equal(rootPackage.version, '1.1.19');
  const androidGradle = readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8');
  assert.match(androidGradle, /versionCode 22/);
});
