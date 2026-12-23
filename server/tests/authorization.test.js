const test = require('node:test');
const assert = require('node:assert/strict');
const { requireAdmin, requireBusinessAccess, requireBrokerManagement } = require('../middleware/auth');
const brokerRoutes = require('../routes/brokerRoutes');
const vehicleRoutes = require('../routes/vehicleRoutes');
const partyRoutes = require('../routes/partyRoutes');
const quoteRoutes = require('../routes/quoteRoutes');
const loadRoutes = require('../routes/loadRoutes');
const { quoteInput } = require('../routes/quoteRoutes');
const { createBroker } = require('../controllers/brokerController');
const { createParty } = require('../controllers/partyController');

function response() {
  let status = 200;
  let body;
  return { status(code) { status = code; return this; }, json(value) { body = value; return this; }, result() { return { status, body }; } };
}

test('business authorization allows admins and employees, while admin authorization rejects employees', () => {
  let nextCalled = false;
  requireBusinessAccess({ employee: { _id: 'employee-1' } }, response(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  const employeeResponse = response();
  requireAdmin({ employee: { _id: 'employee-1' } }, employeeResponse, () => assert.fail('employee must not pass admin middleware'));
  assert.equal(employeeResponse.result().status, 403);

  nextCalled = false;
  requireAdmin({ admin: { _id: 'admin-1' } }, response(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('Broker Management authorization grants Admin and explicitly enabled Employees only', () => {
  let allowed = false;
  requireBrokerManagement({ admin: { _id: 'admin-1' } }, response(), () => { allowed = true; });
  assert.equal(allowed, true);
  allowed = false;
  requireBrokerManagement({ employee: { _id: 'employee-1', status: 'active', canManageBrokers: true } }, response(), () => { allowed = true; });
  assert.equal(allowed, true);
  for (const employee of [
    { _id: 'employee-1', status: 'active', canManageBrokers: false },
    { _id: 'employee-1', status: 'active' },
    { _id: 'employee-1', status: 'inactive', canManageBrokers: true },
  ]) {
    const res = response();
    requireBrokerManagement({ employee }, res, () => assert.fail('Employee without active grant was allowed'));
    assert.equal(res.result().status, 403);
  }
});

function routeMiddlewareNames(router, path, method) {
  const layer = router.stack.find((entry) => entry.route?.path === path && entry.route.methods[method]);
  return layer?.route?.stack?.map((entry) => entry.name) || [];
}

test('mutating business routes retain server-side admin enforcement', () => {
  assert.ok(routeMiddlewareNames(brokerRoutes, '/:id', 'put').includes('requireBrokerManagement'));
  assert.ok(routeMiddlewareNames(brokerRoutes, '/:id/status', 'patch').includes('requireBrokerManagement'));
  assert.ok(routeMiddlewareNames(vehicleRoutes, '/', 'post').includes('requireBrokerManagement'));
  assert.ok(routeMiddlewareNames(vehicleRoutes, '/:id', 'put').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(vehicleRoutes, '/:id', 'delete').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(partyRoutes, '/:id', 'put').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(partyRoutes, '/:id', 'delete').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(brokerRoutes, '/:id/permanent', 'delete').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(partyRoutes, '/:id/permanent', 'delete').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(partyRoutes, '/:id/proposal-automation', 'patch').includes('requireAdmin'));
  assert.equal(routeMiddlewareNames(partyRoutes, '/:id/send-now', 'post').includes('requireAdmin'), false);
  assert.ok(routeMiddlewareNames(quoteRoutes, '/quotations/:id', 'put').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(quoteRoutes, '/quotations/:id', 'delete').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(quoteRoutes, '/settings', 'get').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(quoteRoutes, '/settings/quotation-number', 'get').includes('requireAdmin'));
  assert.ok(routeMiddlewareNames(loadRoutes, '/:id', 'patch').includes('requireAdmin'));
  assert.equal(routeMiddlewareNames(loadRoutes, '/:id/status', 'patch').includes('requireAdmin'), false);
});

test('POD routes require authenticated business access and controller enforces Admin-only deletion', () => {
  assert.ok(loadRoutes.stack.some((entry) => entry.name === 'authenticateAny'));
  assert.equal(routeMiddlewareNames(loadRoutes, '/:id/pods', 'post').includes('requireAdmin'), false);
  assert.equal(routeMiddlewareNames(loadRoutes, '/:id/pods/:podId/content', 'get').includes('requireAdmin'), false);
  assert.match(require('../controllers/podController').remove.toString(), /req\.identity\.accountType !== 'admin'/);
});

test('employee create endpoints reject protected status mass assignment', async () => {
  let res = response();
  await createBroker({ employee: { _id: 'employee-1' }, body: { companyName: 'New Broker', mobile: '9876543210', status: 'inactive' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 403);

  res = response();
  await createParty({ employee: { _id: 'employee-1' }, body: { companyName: 'New Party', email: 'party@example.com', status: 'inactive' } }, res, (error) => { throw error; });
  assert.equal(res.result().status, 403);
});

test('quotation create sanitization ignores identifiers and internal fields', () => {
  const data = quoteInput({
    _id: '507f1f77bcf86cd799439011',
    createdBy: 'attacker',
    customer: { _id: 'existing', name: 'Customer', address: 'Address' },
    quotationNo: 'VHE/TEST/001',
    date: '2026-01-01',
    rates: [{ routeFrom: 'Delhi', routeTo: 'Jaipur', loadWeight: '10 MT', rate: 100, unit: 'PER KGS' }],
    termsAndConditions: 'Valid for 30 days',
  });
  assert.equal(data._id, undefined);
  assert.equal(data.createdBy, undefined);
  assert.equal(data.customer._id, undefined);
});
