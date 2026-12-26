import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const brokerPage = readFileSync(new URL('./BrokerManagement.jsx', import.meta.url), 'utf8');
const partyPage = readFileSync(new URL('./PartyManagement.jsx', import.meta.url), 'utf8');
const brokerRoutes = readFileSync(new URL('../../server/routes/brokerRoutes.js', import.meta.url), 'utf8');
const partyRoutes = readFileSync(new URL('../../server/routes/partyRoutes.js', import.meta.url), 'utf8');
const partyController = readFileSync(new URL('../../server/controllers/partyController.js', import.meta.url), 'utf8');
const partyModel = readFileSync(new URL('../../server/models/ProposalEmailLog.js', import.meta.url), 'utf8');
const brokerService = readFileSync(new URL('../services/brokerService.js', import.meta.url), 'utf8');
const partyService = readFileSync(new URL('../services/partyService.js', import.meta.url), 'utf8');

for (const [entity, page, route, serviceCall, loadingFlag] of [
  ['Broker', brokerPage, brokerRoutes, 'brokerService.permanentlyDelete', 'submitting'],
  ['Party', partyPage, partyRoutes, 'partyService.permanentlyDelete', 'permanentDeleteLoading'],
]) {
  test(`${entity} permanent deletion requires two Admin-only confirmation steps`, () => {
    assert.match(page, /const isAdmin = accountType === 'admin'/);
    assert.match(page, entity === 'Broker' ? /isAdmin && <button[\s\S]*?Permanently Delete/ : /isAdmin && <DangerButton[\s\S]*?Permanently Delete/);
    assert.match(page, /permanentDeleteStep === 1/);
    assert.match(page, /permanentDeleteStep === 2/);
    assert.match(page, /function continuePermanentDelete\(\)[\s\S]*setPermanentDeleteStep\(2\)/);
    assert.match(page, /permanentDeleteConfirmation !== 'DELETE'/);
    assert.match(page, /const permanentDeleteInFlight = useRef\(false\)/);
    assert.match(page, /permanentDeleteInFlight\.current = true/);
    assert.match(page, /permanentDeleteInFlight\.current = false/);
    assert.match(page, /onClick=\{continuePermanentDelete\}>Continue/);
    assert.match(page, new RegExp(`disabled=\\{${loadingFlag} \\|\\| permanentDeleteConfirmation !== 'DELETE'\\} onClick=\\{(?:handlePermanentDelete|confirmPermanentDelete)\\}`));
    const requestFlow = page.slice(page.indexOf('function requestPermanentDelete'), page.indexOf('async function', page.indexOf('function requestPermanentDelete')));
    assert.doesNotMatch(requestFlow, new RegExp(serviceCall));
    const cancelFlow = page.slice(page.indexOf('function closePermanentDelete'), page.indexOf('function continuePermanentDelete'));
    assert.doesNotMatch(cancelFlow, new RegExp(serviceCall), 'cancel closes the confirmation without a delete request');
    assert.match(page, new RegExp(`${serviceCall}\\([^;]*, \\{ force: true \\}\\)`));
    assert.match(page, /setPermanentDeleteError\(`\$\{err\.data\?\.error\?\.message/);
    assert.match(page, entity === 'Party' ? /setRefreshVersion\(\(value\) => value \+ 1\)/ : /refreshBrokers\(\)/);
    assert.match(page, /permanentDeleteInFlight\.current\) return/);
    assert.equal(page.split(serviceCall).length - 1, 1, 'only one destructive service call exists in the page handler');
    assert.match(page, new RegExp(`function closePermanentDelete\\(\\)[\\s\\S]*setPermanentDeleteTarget\\(null\\)[\\s\\S]*setPermanentDeleteStep\\(1\\)[\\s\\S]*setPermanentDeleteConfirmation\\(''\\)`));
    assert.match(route, /router\.delete\('\/:id\/permanent', requireAdmin, permanentlyDelete/);
  });
}

test('Party delete warning explains preserved history and keeps force delete behind exact confirmation', () => {
  assert.match(partyPage, /Historical Loads, proposal email history, and stored historical snapshots will remain/);
  assert.match(partyPage, /onClick=\{continuePermanentDelete\}>Continue/);
  assert.match(partyPage, /permanentDeleteConfirmation !== 'DELETE'/);
  assert.match(partyPage, /You are deleting this Party master record\. Historical Loads and proposal email history will remain\./);
  assert.match(partyPage, /permanentDeleteConfirmation !== 'DELETE'\} onClick=\{confirmPermanentDelete\}/);
  assert.doesNotMatch(partyPage, /Cannot permanently delete this Party because linked business history exists\. Deactivate it instead\./);
  assert.match(partyController, /const force = req\.query\?\.force === 'true'/);
  assert.match(partyController, /if \(!force\) \{[\s\S]*?if \(dependencies\.length\)/);
});

test('both API clients require an explicit force option before sending force=true', () => {
  assert.match(brokerService, /permanentlyDelete\(id, \{ force = false \} = \{\}\)/);
  assert.match(brokerService, /force \? '\?force=true' : ''/);
  assert.match(partyService, /permanentlyDelete\(id, \{ force = false \} = \{\}\)/);
  assert.match(partyService, /force \? '\?force=true' : ''/);
  assert.match(partyService, /request\(`\/parties\/\$\{id\}\/permanent\$\{force \? '\?force=true' : ''\}`?, \{ method: 'DELETE' \}\)/);
});

test('Party email history saves an optional company name snapshot from the server Party record', () => {
  assert.match(partyModel, /partyNameSnapshot:\s*\{\s*type:\s*String,\s*trim:\s*true,\s*default:\s*undefined\s*\}/);
  assert.equal((partyController.match(/partyNameSnapshot: party\.companyName/g) || []).length, 2);
  assert.match(partyController, /ProposalEmailLog\.create\(\{ party: party\._id, partyNameSnapshot: party\.companyName, recipientEmail: recipients\[0\] \|\| party\.email \|\| '', recipientEmails: recipients,[^}]*status: 'sent'/);
  assert.match(partyController, /ProposalEmailLog\.find\(query\)\.sort\(\{ timestamp: -1, _id: -1 \}\)\.limit\(limit\)\.lean\(\)/);
  assert.doesNotMatch(partyController, /ProposalEmailLog\.find\(query\)[^;]*populate/);
  assert.match(partyPage, /Proposal Email Activity/);
});
