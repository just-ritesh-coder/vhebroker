// Local-only integration test. Install mongodb-memory-server with --no-save,
// then run: node tests/employeeBrokerCreate.integration.cjs
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { Admin, Employee, Broker } = require('../models');
const brokerRoutes = require('../routes/brokerRoutes');
const routeRoutes = require('../routes/routeRoutes');
const { errorHandler } = require('../middleware/errorHandler');

async function main() {
  process.env.JWT_SECRET = 'synthetic-broker-integration-secret-32-characters';
  const mongo = await MongoMemoryServer.create();
  let server;
  try {
    await mongoose.connect(mongo.getUri('synthetic_broker_create'));
    await Broker.init();
    const admin = await Admin.create({ name: 'Test Admin', email: 'admin@example.test', passwordHash: 'synthetic' });
    const employee = await Employee.create({ name: 'Test Employee', username: 'synthetic.employee', passwordHash: 'synthetic' });
    const token = (id, accountType) => jwt.sign({ id: String(id), accountType, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const adminToken = token(admin.id, 'admin');
    const employeeToken = token(employee.id, 'employee');
    const app = express();
    app.use(express.json());
    app.use('/api/v1/brokers', brokerRoutes);
    app.use('/api/v1/routes', routeRoutes);
    app.use(errorHandler);
    server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const request = async (path, method, accessToken, body) => {
      const response = await fetch(base + path, {
        method,
        headers: { ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json() };
    };
    const payload = (mobile) => ({
      company_name: `Synthetic Broker ${mobile}`, contact_person: 'Test Contact', mobile,
      routes: [{ from: 'Delhi', to: 'Jaipur' }, { from: 'Jaipur', to: 'Mumbai' }],
      vehicleCapabilities: [{ vehicleType: 'Full Body', capacityTons: 15 }, { vehicleType: 'Container', capacityTons: 20 }],
    });

    assert.equal((await request('/brokers', 'POST', employeeToken, { ...payload('9123456789'), status: 'active' })).status, 403);
    assert.equal(await Broker.countDocuments(), 0);
    assert.equal((await request('/brokers', 'POST', employeeToken, { ...payload('9123456789'), vehicleCapabilities: [{ vehicleType: 'Container' }] })).status, 400);
    assert.equal(await Broker.countDocuments(), 0);
    assert.equal((await request('/brokers', 'POST', null, payload('9123456789'))).status, 401);

    const employeeCreated = await request('/brokers', 'POST', employeeToken, payload('9123456789'));
    assert.equal(employeeCreated.status, 201);
    const id = employeeCreated.body.data.id;
    assert.equal(employeeCreated.body.data.status, 'active');
    assert.equal(employeeCreated.body.data.vehicleCapabilities.length, 2);
    assert.equal(employeeCreated.body.data.routes.length, 2);
    assert.equal((await request('/brokers', 'POST', employeeToken, payload('9123456789'))).status, 409);
    assert.equal(await Broker.countDocuments(), 1);
    const listed = await request('/brokers?q=Synthetic%20Broker', 'GET', employeeToken);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.data.brokers.length, 1);
    assert.equal((await request(`/brokers/${id}`, 'GET', employeeToken)).status, 200);
    const matched = await request('/routes/enquiry?from=Delhi&to=Jaipur&vehicleType=Container&minCapacity=20', 'GET', employeeToken);
    assert.equal(matched.status, 200);
    assert.equal(matched.body.data.results[0].id, id);

    const adminCreated = await request('/brokers', 'POST', adminToken, { ...payload('9234567890'), status: 'inactive' });
    assert.equal(adminCreated.status, 201);
    assert.equal(adminCreated.body.data.status, 'inactive');
    assert.equal((await request(`/brokers/${id}`, 'PUT', employeeToken, { notes: 'blocked' })).status, 403);
    assert.equal((await request(`/brokers/${id}`, 'DELETE', employeeToken)).status, 403);
    assert.equal((await request(`/brokers/${id}/status`, 'PATCH', employeeToken, { status: 'inactive' })).status, 403);
    const unchanged = await Broker.findById(id).lean();
    assert.equal(unchanged.status, 'active');
    assert.equal(unchanged.isArchived, false);
    assert.equal(unchanged.notes, '');
    assert.equal(await Broker.countDocuments(), 2);
    console.log('PASS: HTTP 400/401/403/409, Admin and Employee create, multiple capabilities/routes, list, enquiry, RBAC, no partial/duplicate records');
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await mongo.stop();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
