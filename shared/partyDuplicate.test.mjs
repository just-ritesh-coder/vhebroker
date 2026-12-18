import test from 'node:test';
import assert from 'node:assert/strict';
import { matchPartyDuplicates, normalizeGstin, normalizePartyMobile, normalizePartyName } from './partyDuplicate.mjs';

const parties = [
  { _id: 'a', companyName: 'ABC Transport Pvt. Ltd.', contactPerson: 'A Contact', mobile: '+91 98765 43210', gstin: '27ABCDE1234F1Z5', city: 'Mumbai', email: 'private@example.com', address: 'Private address', password: 'never' },
  { _id: 'b', companyName: 'Other Logistics', mobile: '9123456789', gstin: '29ABCDE1234F1Z5', city: 'Pune' },
];

test('GSTIN normalization trims and compares case-insensitively without format validation', () => {
  assert.equal(normalizeGstin(' 27abcde1234f1z5 '), '27ABCDE1234F1Z5');
  assert.equal(normalizeGstin('not a validated gstin'), 'NOT A VALIDATED GSTIN');
  assert.notEqual(normalizeGstin('27ABCDE1234F1Z5'), normalizeGstin('29ABCDE1234F1Z5'));
});

test('mobile normalization handles Indian country code and common separators conservatively', () => {
  assert.equal(normalizePartyMobile('9876543210'), '9876543210');
  for (const value of ['+91 98765 43210', '91-9876543210', '0 98765-43210', '(98765) 43210']) {
    assert.equal(normalizePartyMobile(value), '9876543210');
  }
  assert.notEqual(normalizePartyMobile('9123456789'), normalizePartyMobile('9876543210'));
  assert.notEqual(normalizePartyMobile('+1 212 555 0123'), normalizePartyMobile('2125550123'));
});

test('company-name normalization ignores case, repeated spaces and common punctuation', () => {
  assert.equal(normalizePartyName('  ABC   Transport Pvt. Ltd. '), 'abc transport pvt ltd');
  assert.equal(normalizePartyName('ABC Transport Pvt Ltd'), normalizePartyName('ABC Transport Pvt. Ltd.'));
  assert.notEqual(normalizePartyName('ABC Transport'), normalizePartyName('ABC Transports'));
});

test('matching classifies exact GSTIN above mobile and returns sanitized candidates', () => {
  const result = matchPartyDuplicates({ gstin: ' 27abcde1234f1z5 ', mobile: '9999999999', companyName: 'Different Draft' }, parties);
  assert.equal(result.classification, 'exact_gstin');
  assert.equal(result.autoSelectable, true);
  assert.equal(result.candidates[0].id, 'a');
  assert.deepEqual(result.candidates[0].matchTypes, ['exact_gstin']);
  assert.deepEqual(Object.keys(result.candidates[0]).sort(), ['city', 'companyName', 'contactPerson', 'gstin', 'id', 'matchTypes', 'mobile'].sort());
});

test('matching recognizes exact mobile even when country code and separators differ', () => {
  const result = matchPartyDuplicates({ mobile: '98765-43210' }, parties);
  assert.equal(result.classification, 'exact_mobile');
  assert.equal(result.candidates[0].id, 'a');
});

test('normalized name is a possible match and is never auto-selectable', () => {
  const result = matchPartyDuplicates({ companyName: 'abc transport pvt ltd' }, parties);
  assert.equal(result.classification, 'possible_name');
  assert.equal(result.autoSelectable, false);
  assert.deepEqual(result.candidates[0].matchTypes, ['possible_name']);
});

test('no matching identity returns an empty result', () => {
  assert.deepEqual(matchPartyDuplicates({ companyName: 'New Company', gstin: '99ZZZZZ9999Z9Z9' }, parties), {
    classification: 'none', reason: 'no_match', autoSelectable: false, candidates: [],
  });
});

test('multiple normalized names and multiple strong matches remain ambiguous', () => {
  const sameNameParties = [...parties, { _id: 'c', companyName: 'ABC Transport Pvt Ltd', mobile: '9000000000' }];
  const byName = matchPartyDuplicates({ companyName: 'ABC Transport Pvt. Ltd.' }, sameNameParties);
  assert.equal(byName.classification, 'ambiguous');
  assert.equal(byName.autoSelectable, false);
  const byGstin = matchPartyDuplicates({ gstin: '27ABCDE1234F1Z5' }, [parties[0], { ...parties[0], _id: 'duplicate' }]);
  assert.equal(byGstin.classification, 'ambiguous');
  assert.equal(byGstin.candidates.length, 2);
});

test('GSTIN Party A and mobile Party B produce conflict candidates without auto-selection', () => {
  const result = matchPartyDuplicates({ gstin: '27ABCDE1234F1Z5', mobile: '9123456789' }, parties);
  assert.equal(result.classification, 'conflict');
  assert.equal(result.reason, 'gstin_mobile_conflict');
  assert.equal(result.autoSelectable, false);
  assert.deepEqual(result.candidates.map(({ id }) => id), ['a', 'b']);
});
