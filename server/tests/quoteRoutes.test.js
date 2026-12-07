const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const quoteRoutes = require('../routes/quoteRoutes');

test('quotation routes reject requests without a BMS session', async () => {
  const app = express();
  app.use('/vhe-q', quoteRoutes);
  const server = app.listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/vhe-q/quotations`);
    assert.equal(response.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('quotation input keeps the existing rate format and rejects incomplete rates', () => {
  const input = {
    quotationNo: 'VHE/2026-27/003', date: '2026-12-03',
    customer: { name: 'Example Ltd', address: 'Bhiwandi' },
    rates: [{ routeFrom: 'Bhiwandi', routeTo: 'Pune', loadWeight: '3 MT', rate: 1200, unit: 'PER MT' }],
    termsAndConditions: 'First term\nSecond term',
  };
  const normalized = quoteRoutes.quoteInput(input);
  assert.equal(normalized.table1[0].rate, '1200 PER MT');
  assert.deepEqual(normalized.termsAndConditions, ['First term', 'Second term']);
  assert.throws(() => quoteRoutes.quoteInput({ ...input, rates: [{ ...input.rates[0], routeTo: '' }] }), /Each rate needs/);
});
