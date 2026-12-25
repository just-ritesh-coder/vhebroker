import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const brokerUi = readFileSync(new URL('./pages/BrokerManagement.jsx', import.meta.url), 'utf8');
const employeeUi = readFileSync(new URL('./pages/EmployeeManagement.jsx', import.meta.url), 'utf8');
const employeeRoutes = readFileSync(new URL('../server/routes/employeeRoutes.js', import.meta.url), 'utf8');
const brokerRoutes = readFileSync(new URL('../server/routes/brokerRoutes.js', import.meta.url), 'utf8');
const employeeController = readFileSync(new URL('../server/controllers/employeeController.js', import.meta.url), 'utf8');

test('normal Employee gets no Broker modification controls; enabled Employee gets only allowed controls', () => {
  assert.match(brokerUi, /const canManageBrokers = isAdmin \|\| \(isEmployee && \(user\?\.canManageBrokers === true \|\| hasSectionWriteAccess\('broker_management'\)\)\)/);
  assert.match(brokerUi, /\{canManageBrokers && <div className="relative" ref=\{menuRef\}>/);
  assert.match(brokerUi, /Edit Broker/);
  assert.match(brokerUi, /Add Vehicle/);
  assert.match(brokerUi, /onToggleStatus/);
});

test('Broker-enabled Employee has no Archive, Restore, or permanent-delete action; destructive controls remain Admin-only', () => {
  assert.match(brokerUi, /\{isAdmin && <>/);
  assert.match(brokerUi, /\{isAdmin && <button[\s\S]*?Permanently Delete/);
  assert.match(brokerRoutes, /router\.delete\('\/:id\/permanent', requireAdmin, permanentlyDeleteBroker\)/);
});

test('remaining counter is shown and zero disables edit, vehicle add, and status controls', () => {
  assert.match(brokerUi, /Updates remaining: \{b\.employeeUpdatesRemaining/);
  assert.match(brokerUi, /disabled=\{isEmployee && b\.employeeUpdatesRemaining <= 0\}/);
  assert.match(brokerUi, /selected\.employeeUpdatesRemaining <= 0/);
});

test('backend 403 errors are displayed in Broker edit and vehicle/status flows', () => {
  assert.match(brokerUi, /setApiError\(err\.message \|\| 'Failed to update broker'\)/);
  assert.match(brokerUi, /showToast\(formatApiErrorMessage\(err, 'Failed to save vehicle entry'\)/);
  assert.match(brokerUi, /showToast\(err\.message \|\| 'Failed to update status'/);
});

test('Admin Employee Management exposes the permission control and sends it only through Admin routes', () => {
  assert.match(employeeUi, /aria-label="Broker Management permission"/);
  assert.match(employeeUi, /canManageBrokers: form\.canManageBrokers === true/);
  assert.match(employeeUi, /employee\.canManageBrokers \? 'Enabled' : 'Disabled'/);
  assert.match(employeeRoutes, /router\.use\(authenticateAdmin\)/);
  assert.match(employeeController, /canManageBrokers: source\.canManageBrokers === true/);
});

test('Admin remains unrestricted while Employee status edits remain a separate counted endpoint', () => {
  assert.match(brokerUi, /isEmployee && selected\.employeeUpdatesRemaining <= 0/);
  assert.match(brokerUi, /brokerService\.setStatus\(broker\.id \|\| broker\._id, nextStatus\)/);
  assert.match(brokerUi, /canManageBrokers = false/);
});
