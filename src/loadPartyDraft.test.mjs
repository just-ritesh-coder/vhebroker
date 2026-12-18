import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEmptyLoadPartyDrafts, createEmptyLoadPartyDuplicateChecks, updateLoadPartyDraft, updateLoadPartyDuplicateCheck, invalidateLoadPartyDuplicateCheck, isPartyDuplicateIdentityField, selectedLoadPartyCandidate, validateNewPartyDraft } from './utils/loadPartyDraft.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Consignor and Consignee start with independent new Party drafts', () => {
  const drafts = createEmptyLoadPartyDrafts();
  assert.notEqual(drafts.consignor, drafts.consignee);
  const next = updateLoadPartyDraft(drafts, 'consignor', 'companyName', 'Sender Co');
  assert.equal(next.consignor.companyName, 'Sender Co');
  assert.equal(next.consignee.companyName, '');
  assert.equal(drafts.consignor.companyName, '');
});

test('new Party draft requires schema-required name and email while other fields stay optional', () => {
  assert.deepEqual(validateNewPartyDraft({}), { companyName: 'Company name is required', email: 'Email is required' });
  assert.deepEqual(validateNewPartyDraft({ companyName: 'Sender Co', email: 'sender@example.com' }), {});
  assert.equal(validateNewPartyDraft({ companyName: 'Sender Co', email: 'not-an-email' }).email, 'Enter a valid email address');
  assert.deepEqual(validateNewPartyDraft({ companyName: 'Sender Co', email: 'sender@example.com', mobile: '', gstin: '', city: '', address: '' }), {});
});

test('duplicate-check state stays independent by role and identity edits invalidate only that role', () => {
  const checks = createEmptyLoadPartyDuplicateChecks();
  assert.notEqual(checks.consignor, checks.consignee);
  const checked = updateLoadPartyDuplicateCheck(checks, 'consignor', { status: 'ready', result: { classification: 'possible_name' } });
  const invalidated = invalidateLoadPartyDuplicateCheck(checked, 'consignor');
  assert.deepEqual(invalidated.consignor, { status: 'idle', result: null, error: '' });
  assert.deepEqual(invalidated.consignee, { status: 'idle', result: null, error: '' });
  for (const field of ['companyName', 'mobile', 'gstin']) assert.equal(isPartyDuplicateIdentityField(field), true);
  assert.equal(isPartyDuplicateIdentityField('email'), false);
  assert.equal(isPartyDuplicateIdentityField('city'), false);
});

test('explicit candidate resolution stores the real Party ID and never a draft identity as an ID', () => {
  const candidate = { id: 'real-party-id', companyName: 'Existing Party', matchTypes: ['possible_name'] };
  assert.deepEqual(selectedLoadPartyCandidate(candidate), { party: 'real-party-id', name: 'Existing Party', display: 'Existing Party', item: candidate });
  assert.equal(selectedLoadPartyCandidate({ companyName: 'Draft Company' }), null);
});

test('both Load Party roles expose independent Existing/New modes and schema-backed fields', () => {
  const form = read('./components/LoadEntryForm.jsx');
  for (const role of ['Consignor', 'Consignee']) {
    const invocation = form.slice(form.indexOf(`<PartyPicker label="${role}"`));
    assert.ok(invocation.startsWith(`<PartyPicker label="${role}" kind="party"`));
    assert.ok(invocation.includes('allowNew={!editing}'));
    assert.ok(invocation.includes(`mode={partyModes.${role.toLowerCase()}}`));
    assert.ok(invocation.includes(`draft={partyDrafts.${role.toLowerCase()}}`));
    assert.ok(form.includes('id={`load-${kind}-company-name`} label="Party / Company Name" required'));
    assert.match(form, /label="Email" type="email" required/);
    assert.match(form, /label="Mobile \/ Phone" type="tel"/);
    assert.match(form, /label="GSTIN"/);
    assert.ok(form.includes('<CityAutocomplete id={`load-${kind}-city`} label="City"'));
    assert.match(form, /label="Address" value=\{draft\.address\}/);
  }
});

test('existing Party selection keeps its ID and Load submission owns New Party creation', () => {
  const form = read('./components/LoadEntryForm.jsx');
  assert.match(form, /onChange\(\{ party: id, name, display: name, item \}\)/);
  assert.match(form, /if \(mode === 'new'\) set\(role, \{ party: null, name: '' \}\)/);
  assert.match(form, /check\.status !== 'ready' \|\| check\.result\?\.classification !== 'none'/);
  assert.match(form, /consignorNewParty: partyDrafts\.consignor/);
  assert.match(form, /consigneeNewParty: partyDrafts\.consignee/);
  assert.doesNotMatch(form, /partyService\.(create|update)\(/);
  assert.match(form, /allowNew=\{!editing\}/);
});

test('both New Load roles check duplicates independently, show classifications and require an explicit choice', () => {
  const form = read('./components/LoadEntryForm.jsx');
  const service = read('./services/partyService.js');
  assert.match(service, /request\('\/parties\/check-duplicate'/);
  for (const role of ['consignor', 'consignee']) {
    assert.ok(form.includes(`duplicateCheck={partyDuplicateChecks.${role}}`));
    assert.ok(form.includes(`onCheckDuplicate={() => checkPartyDuplicates('${role}')}`));
    assert.ok(form.includes(`onUseExisting={(candidate) => useExistingParty('${role}', candidate)}`));
  }
  assert.match(form, /classification === 'exact_gstin'[\s\S]*Existing Party Found/);
  assert.match(form, /classification === 'exact_mobile'[\s\S]*Existing Party Found/);
  assert.match(form, /classification === 'possible_name'[\s\S]*Possible Existing Party/);
  assert.match(form, /classification === 'conflict'[\s\S]*GSTIN and mobile match different Parties/);
  assert.match(form, /classification === 'none'[\s\S]*No existing Party found/);
  assert.match(form, /onClick=\{\(\) => onUseExisting\(candidate\)\}>Use Existing Party/);
  assert.match(form, /if \(isPartyDuplicateIdentityField\(field\)\)[\s\S]*invalidateLoadPartyDuplicateCheck/);
  assert.match(form, /check\.status !== 'ready' \|\| check\.result\?\.classification !== 'none'/);
  assert.doesNotMatch(form, /partyService\.(create|update)\(/);
});

test('New Party draft state is not sent as a Load snapshot, and Memo/location fields remain', () => {
  const form = read('./components/LoadEntryForm.jsx');
  const submit = form.slice(form.indexOf('const data = {'), form.indexOf('await loadService.create(data)'));
  assert.match(submit, /consignor: \{ party: partyModes\.consignor === 'existing'/);
  assert.match(submit, /consignee: \{ party: partyModes\.consignee === 'existing'/);
  assert.match(submit, /consignorNewParty: partyDrafts\.consignor/);
  assert.match(submit, /consigneeNewParty: partyDrafts\.consignee/);
  assert.match(submit, /memoNumber: form\.memoNumber\.trim\(\)/);
  for (const id of ['load-entry-from', 'load-entry-to', 'load-entry-loading', 'load-entry-unloading']) assert.match(form, new RegExp(`<CityAutocomplete id="${id}"`));
});
