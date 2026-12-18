import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./pages/LoadManagementWorkflow.jsx', import.meta.url), 'utf8');

test('Load Details offers Admin-only Add, Change, or Edit Broker actions by snapshot state', () => {
  assert.match(source, /brokerMode === 'none' \? 'Add Broker' : brokerMode === 'custom' \? 'Edit Broker' : 'Change Broker'/);
  assert.match(source, /function LoadDetails\(\{[^}]*onManageBroker[^}]*\}\)/);
  assert.match(source, /isAdmin && <SecondaryButton type="button"[^>]*onClick=\{\(\) => onManageBroker\(load\)\}/);
  assert.match(source, /onManageBroker=\{setBrokerEditorLoad\}/);
  assert.match(source, /isAdmin && brokerEditorLoad && <BrokerAssignmentDialog/);
  assert.match(source, /accountType === 'admin'/);
});

test('Add Broker click opens the existing Phase 5B editor and success refreshes Load Details', () => {
  assert.match(source, /const \[brokerEditorLoad, setBrokerEditorLoad\] = useState\(null\)/);
  assert.match(source, /onClose=\{\(\) => setBrokerEditorLoad\(null\)\}/);
  assert.match(source, /onSaved=\{\(updated\) => \{ setBrokerEditorLoad\(null\); setSelected\(updated\); setRefresh\(\(value\) => value \+ 1\); \}\}/);
  assert.match(source, /catch \(requestError\) \{\s*setError\(requestError\.message \|\| 'Unable to update the Load Broker\.'/);
  assert.match(source, /onClose=\{saving \? \(\) => \{\} : onClose\}/);
});

test('Load Details Broker editor saves through the protected Load update path and refreshes snapshots', () => {
  assert.match(source, /loadService\.update\(load\._id \|\| load\.id, result\.payload\)/);
  assert.match(source, /setSelected\(updated\); setRefresh/);
  assert.match(source, /load\.brokerSnapshot \|\| \{\}/);
  assert.doesNotMatch(source, /brokerService\.(create|update)\(/);
  assert.doesNotMatch(source, /brokerService\.getById\(/);
  const loadRoutes = readFileSync(new URL('../server/routes/loadRoutes.js', import.meta.url), 'utf8');
  assert.match(loadRoutes, /router\.patch\('\/:id', requireAdmin, updateLoad\)/);
});
