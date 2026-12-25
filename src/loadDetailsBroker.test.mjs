import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLoadEditPayload, loadToForm } from './utils/loadEdit.mjs';
import { displayLoadPoints } from './utils/loadPoints.mjs';

const source = readFileSync(new URL('./pages/LoadManagementWorkflow.jsx', import.meta.url), 'utf8');

test('Load Details displays snapshot name/contact and a safe no-Broker placeholder without management controls', () => {
  assert.match(source, /function LoadDetails\(\{ load, isAdmin, onEdit, onDelete, onTransition/);
  assert.match(source, /const broker = load\.brokerSnapshot \|\| \{\}/);
  assert.match(source, /detail\('Broker Name', broker\.name \|\| broker\.companyName \|\| 'No Broker'\)/);
  assert.match(source, /detail\('Broker Contact', broker\.mobile\)/);
  assert.doesNotMatch(source, /Add Broker|Change Broker|Edit Broker|Remove Broker|Manage Load Broker|onManageBroker|BrokerAssignmentDialog/);
  assert.doesNotMatch(source, /brokerEditorLoad|brokerModeFromLoad|brokerAssignmentPayload|brokerService/);
});

test('Edit Load remains the sole Load-local path for adding, changing, correcting, or removing Broker snapshots', () => {
  const empty = loadToForm({ broker: null, brokerSnapshot: { broker: null, name: '', companyName: '', mobile: '' } });
  empty.lrBroker = { name: 'Carrier One', contactNumber: '1111111111' };
  empty.brokerSnapshotChanged = true;
  assert.deepEqual(buildLoadEditPayload(empty).lrBroker, { name: 'Carrier One', contactNumber: '1111111111' });

  const existing = loadToForm({ broker: 'main-broker-id', brokerSnapshot: { broker: 'main-broker-id', name: 'Carrier One', mobile: '1111111111' } });
  existing.lrBroker = { name: 'Carrier Two', contactNumber: '2222222222' };
  existing.brokerSnapshotChanged = true;
  const changed = buildLoadEditPayload(existing);
  assert.deepEqual(changed.lrBroker, { name: 'Carrier Two', contactNumber: '2222222222' });
  assert.equal('broker' in changed, false);

  existing.lrBroker = { name: 'Carrier Two', contactNumber: '3333333333' };
  const corrected = buildLoadEditPayload(existing);
  assert.deepEqual(corrected.lrBroker, { name: 'Carrier Two', contactNumber: '3333333333' });

  existing.lrBroker = { name: '', contactNumber: '' };
  assert.deepEqual(buildLoadEditPayload(existing).lrBroker, { name: '', contactNumber: '' });
});

test('Load Edit uses the existing protected Load endpoint and has no Broker-management permission dependency', () => {
  const form = readFileSync(new URL('./components/LoadEntryForm.jsx', import.meta.url), 'utf8');
  assert.match(form, /loadService\.update\(load\._id \|\| load\.id, buildLoadEditPayload\(form\)\)/);
  assert.match(form, /lrBroker: \{ name: form\.lrBroker\.name\.trim\(\), contactNumber: form\.lrBroker\.contactNumber\.trim\(\) \}/);
  assert.doesNotMatch(form, /canManageBrokers|brokerService|lrBrokerService\.(create|update)/);
  const routes = readFileSync(new URL('../server/routes/loadRoutes.js', import.meta.url), 'utf8');
  assert.match(routes, /router\.patch\('\/:id', requireAdmin, updateLoad\)/);
  assert.doesNotMatch(routes, /requireBrokerManagement/);
});

test('historical main Broker references and custom Broker snapshots render from Load-local snapshots', () => {
  assert.match(source, /const broker = load\.brokerSnapshot \|\| \{\}/);
  assert.match(source, /detail\('Broker Name', broker\.name \|\| broker\.companyName \|\| 'No Broker'\)/);
  assert.match(source, /load\.brokerSnapshot\?\.companyName \|\| load\.brokerSnapshot\?\.name/);
});

test('Load Details uses plural points in order and safely falls back to historical singular fields', () => {
  assert.match(source, /detail\('Loading Points', displayLoadPoints\(load, 'loadingPoints', 'loadingPoint'\)\)/);
  assert.match(source, /detail\('Unloading Points', displayLoadPoints\(load, 'unloadingPoints', 'unloadingPoint'\)\)/);
  assert.equal(displayLoadPoints({ loadingPoints: ['Malad', 'Bhiwandi'] }, 'loadingPoints', 'loadingPoint'), 'Malad → Bhiwandi');
  assert.equal(displayLoadPoints({ unloadingPoint: 'Old Gate' }, 'unloadingPoints', 'unloadingPoint'), 'Old Gate');
  assert.equal(displayLoadPoints({ unloadingPoints: [] }, 'unloadingPoints', 'unloadingPoint'), '');
});
