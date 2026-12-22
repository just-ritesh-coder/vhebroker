import test from 'node:test';
import assert from 'node:assert/strict';
import { addEwayBill, cleanEwayBills, ewayBillsFromLoad, MAX_EWAY_BILLS, removeEwayBill, validateEwayBills } from './ewayBills.mjs';

test('E-Way bill hydration preserves plural order and supports singular legacy records', () => {
  assert.deepEqual(ewayBillsFromLoad({ ewayBills: [{ number: '00123', expiryDate: '2026-12-24' }, { number: '987654321098', expiryDate: '2026-12-26' }] }), [
    { number: '00123', expiryDate: '2026-12-24' }, { number: '987654321098', expiryDate: '2026-12-26' },
  ]);
  assert.deepEqual(ewayBillsFromLoad({ ewayBillNumber: '00123', ewayBillExpiresAt: '2026-12-24' }), [{ number: '00123', expiryDate: '2026-12-24' }]);
  assert.deepEqual(ewayBillsFromLoad({}), []);
});

test('blank additional E-Way rows are omitted and number strings retain leading zeros', () => {
  assert.deepEqual(cleanEwayBills([{ number: ' 00123 ', expiryDate: '2026-12-24' }, { number: '', expiryDate: '' }]), [{ number: '00123', expiryDate: '2026-12-24' }]);
  assert.equal(typeof cleanEwayBills([{ number: '00123', expiryDate: '2026-12-24' }])[0].number, 'string');
});

test('E-Way validation allows ten ordered complete bills and rejects eleven', () => {
  assert.equal(MAX_EWAY_BILLS, 10);
  const ten = Array.from({ length: 10 }, (_, index) => ({ number: `000${index}`, expiryDate: '2026-12-24' }));
  assert.equal(validateEwayBills(ten), '');
  assert.match(validateEwayBills([...ten, { number: '11', expiryDate: '2026-12-25' }]), /up to 10/);
  assert.equal(cleanEwayBills(ten)[0].number, '0000');
});

test('incomplete pairs, duplicate numbers, malformed values and invalid dates are rejected', () => {
  assert.match(validateEwayBills([{ number: '123', expiryDate: '' }]), /expiry date is required/);
  assert.match(validateEwayBills([{ number: '', expiryDate: '2026-12-24' }]), /number is required/);
  assert.match(validateEwayBills([{ number: '00123', expiryDate: '2026-12-24' }, { number: ' 00123 ', expiryDate: '2026-12-25' }]), /unique/);
  assert.match(validateEwayBills('not an array'), /list/);
  assert.match(validateEwayBills([null]), /invalid/);
  assert.match(validateEwayBills([{ number: 123, expiryDate: '2026-12-24' }]), /text/);
  assert.match(validateEwayBills([{ number: '123', expiryDate: '2026-02-30' }]), /invalid/);
});

test('E-Way row add/remove actions retain a primary row and stop at ten', () => {
  let rows = [{ number: '', expiryDate: '' }];
  rows = addEwayBill(rows);
  assert.equal(rows.length, 2);
  assert.equal(removeEwayBill(rows, 0).length, 1);
  assert.equal(removeEwayBill([{ number: 'x', expiryDate: '2026-12-24' }], 0).length, 1);
  while (rows.length < MAX_EWAY_BILLS) rows = addEwayBill(rows);
  assert.equal(addEwayBill(rows), rows);
});
