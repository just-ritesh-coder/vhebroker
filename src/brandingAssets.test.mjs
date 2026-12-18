import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const pngSize = (path) => {
  const png = readFileSync(resolve(root, path));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${path} must be a PNG`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

test('web, login, sidebar, Electron and Android branding point to VHE icon assets', () => {
  const packageJson = JSON.parse(read('package.json'));
  const electronMain = read('electron/main.js');
  const sidebar = read('src/layouts/Sidebar.jsx');
  const header = read('src/layouts/Header.jsx');
  const login = read('src/pages/Login.jsx');
  const androidStyles = read('android/app/src/main/res/values/styles.xml');
  assert.match(read('index.html'), /rel="icon" type="image\/png" href="\.\/icon\.png"/);
  assert.match(sidebar, /src="\.\/icon\.png" alt="Veer Hanuman Express"/);
  assert.match(header, /src="\.\/icon\.png" alt=""/);
  assert.match(login, /src="\.\/icon\.png" alt="Veer Hanuman Express"/);
  assert.equal(packageJson.build.icon, 'build/icon.ico');
  assert.equal(packageJson.build.win.icon, 'build/icon.ico');
  assert.equal(packageJson.build.nsis.installerIcon, 'build/icon.ico');
  assert.equal(packageJson.build.nsis.uninstallerIcon, 'build/icon.ico');
  assert.equal(packageJson.build.nsis.installerHeaderIcon, 'build/icon.ico');
  assert.equal(packageJson.build.nsis.createDesktopShortcut, true);
  assert.equal(packageJson.build.nsis.createStartMenuShortcut, true);
  assert.match(electronMain, /icon: path\.join\(__dirname, '\.\.\/build\/icon\.ico'\)/);
  assert.match(read('android/app/src/main/AndroidManifest.xml'), /android:icon="@mipmap\/ic_launcher"/);
  assert.match(read('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml'), /foreground android:drawable="@drawable\/launcher_mark"/);
  assert.match(read('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml'), /foreground android:drawable="@drawable\/launcher_mark"/);
  assert.match(read('android/app/src/main/res/values/ic_launcher_background.xml'), /#F6F6F6/);
  assert.match(androidStyles, /windowSplashScreenAnimatedIcon">@drawable\/launcher_mark/);
});

test('web and Electron PNGs use the 256px source export and Android launcher densities are populated', () => {
  assert.deepEqual(pngSize('public/icon.png'), [256, 256]);
  assert.deepEqual(pngSize('build/icon.png'), [256, 256]);
  assert.deepEqual(pngSize('android/app/src/main/res/drawable-nodpi/launcher_mark.png'), [432, 432]);
  for (const [density, size] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png']) {
      assert.deepEqual(pngSize(`android/app/src/main/res/mipmap-${density}/${name}`), [size, size]);
    }
  }
  const ico = readFileSync(resolve(root, 'build/icon.ico'));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.ok(ico.readUInt16LE(4) > 0, 'Windows icon must include at least one image');
});
