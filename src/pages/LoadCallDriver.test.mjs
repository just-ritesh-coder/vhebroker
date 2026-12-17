import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('./LoadManagementWorkflow.jsx', import.meta.url), 'utf8');
const manifest = readFileSync(new URL('../../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');

test('Call Driver is Android-only and does not render a link when the number is invalid or missing', () => {
  assert.match(page, /function DriverCallLink\(\{ number \}\)/);
  assert.match(page, /const href = driverTelUri\(number\);\s*if \(!isAndroid \|\| !href\) return null;/);
  assert.match(page, /<a href=\{href\}[^>]*aria-label="Call Driver"/);
});

test('Active and delivered Load cards and Load Details expose the driver action where applicable', () => {
  assert.match(page, /<DriverCallLink number=\{load\.driverMobile\} \/>/);
  assert.match(page, /detail\('Driver Mobile', load\.driverMobile\)/);
  assert.match(page, /data-label="Driver \/ Contact"/);
  assert.match(page, /data-label="Action"[\s\S]*?<DriverCallLink number=\{load\.driverMobile\} \/>/);
  assert.match(page, /load-detail-actions flex flex-wrap gap-2[\s\S]*?<DriverCallLink number=\{load\.driverMobile\} \/>/);
});

test('Call Driver remains available to every Load viewer without granting edit permission', () => {
  assert.match(page, /const toast = useContext\(ToastContext\); const \{ accountType \} = useAuth\(\); const isAdmin = accountType === 'admin';/);
  assert.match(page, /<DriverCallLink number=\{load\.driverMobile\} \/>/);
  assert.match(page, /\{isAdmin && <SecondaryButton onClick=\{\(\) => onEdit\(load\)\}>/);
});

test('Call Driver button fits wrapped mobile action rows and manifest does not request CALL_PHONE', () => {
  assert.match(page, /load-detail-actions flex flex-wrap gap-2/);
  assert.match(page, /table-card-actions"><div className="flex flex-wrap gap-2"/);
  assert.match(page, /min-h-11 items-center/);
  assert.doesNotMatch(manifest, /android\.permission\.CALL_PHONE/);
});
