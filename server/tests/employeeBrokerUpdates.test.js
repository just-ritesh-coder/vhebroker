const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { Employee, EmployeeBrokerUpdateLog, EmployeeBrokerUpdateQuota } = require('../models');
const { runEmployeeBrokerUpdate } = require('../services/employeeBrokerUpdates');

const employeeA = '507f1f77bcf86cd799439011';
const employeeB = '507f1f77bcf86cd799439012';
const brokerX = '507f1f77bcf86cd799439021';
const brokerY = '507f1f77bcf86cd799439022';
const keyOf = (employee, broker) => `${employee}:${broker}`;

function installTransactionalModelMocks(t, employeeRows = {}) {
  const quotas = new Map();
  const logs = [];
  let transactionTail = Promise.resolve();
  const findOne = (filter) => ({ lean: async () => quotas.has(keyOf(String(filter.employee), String(filter.broker)))
    ? { used: quotas.get(keyOf(String(filter.employee), String(filter.broker))) }
    : null });

  t.mock.method(EmployeeBrokerUpdateQuota, 'findOne', findOne);
  t.mock.method(EmployeeBrokerUpdateQuota, 'updateOne', async (filter, update) => {
    const key = keyOf(String(filter.employee), String(filter.broker));
    if (!quotas.has(key)) quotas.set(key, update.$setOnInsert.used);
    return { acknowledged: true };
  });
  t.mock.method(EmployeeBrokerUpdateQuota, 'findOneAndUpdate', async (filter, update) => {
    const key = keyOf(String(filter.employee), String(filter.broker));
    const used = quotas.get(key) || 0;
    if (used >= filter.used.$lt) return null;
    const next = used + update.$inc.used;
    quotas.set(key, next);
    return { used: next };
  });
  t.mock.method(EmployeeBrokerUpdateLog, 'countDocuments', async (filter) => logs.filter((log) =>
    String(log.employee) === String(filter.employee) && String(log.broker) === String(filter.broker)
  ).length);
  t.mock.method(EmployeeBrokerUpdateLog, 'create', async (entries) => { logs.push(...entries); return entries; });
  t.mock.method(Employee, 'findById', (id) => ({
    session() { return this; },
    select: async () => employeeRows[String(id)] || null,
  }));
  t.mock.method(mongoose, 'startSession', async () => ({
    async withTransaction(callback) {
      const previous = transactionTail;
      let release;
      transactionTail = new Promise((resolve) => { release = resolve; });
      await previous;
      const quotaSnapshot = new Map(quotas);
      const logLength = logs.length;
      try { return await callback(); }
      catch (error) {
        quotas.clear();
        quotaSnapshot.forEach((value, key) => quotas.set(key, value));
        logs.length = logLength;
        throw error;
      } finally { release(); }
    },
    async endSession() {},
  }));
  return { quotas, logs };
}

function managerRows() {
  return {
    [employeeA]: { _id: employeeA, name: 'Employee A', status: 'active', canManageBrokers: true },
    [employeeB]: { _id: employeeB, name: 'Employee B', status: 'active', canManageBrokers: true },
  };
}

test('per-pair usage is independent across Employees and Brokers and survives permission toggles', async (t) => {
  const employees = managerRows();
  const { quotas, logs } = installTransactionalModelMocks(t, employees);
  const run = (employeeId, brokerId, action = 'broker_edit') => runEmployeeBrokerUpdate({ employeeId, brokerId, action, mutate: async () => 'saved' });

  await run(employeeA, brokerX, 'broker_edit');
  await run(employeeA, brokerX, 'vehicle_add');
  employees[employeeA].canManageBrokers = false;
  await assert.rejects(run(employeeA, brokerX), { statusCode: 403 });
  employees[employeeA].canManageBrokers = true;
  assert.equal((await run(employeeA, brokerX, 'deactivate')).updatesRemaining, 0);
  await assert.rejects(run(employeeA, brokerX), { statusCode: 403 });
  assert.equal((await run(employeeA, brokerY)).updatesRemaining, 2);
  assert.equal((await run(employeeB, brokerX)).updatesRemaining, 2);
  assert.equal(quotas.get(keyOf(employeeA, brokerX)), 3);
  assert.equal(logs.length, 5);
  assert.deepEqual(logs.slice(0, 3).map((log) => log.action), ['broker_edit', 'vehicle_add', 'deactivate']);
  assert.equal(logs[0].employeeNameSnapshot, 'Employee A');
});

test('Admin mutation path has no Employee quota or audit entry', async (t) => {
  const { quotas, logs } = installTransactionalModelMocks(t, managerRows());
  for (let index = 0; index < 5; index++) {
    const result = await runEmployeeBrokerUpdate({ employeeId: null, brokerId: null, action: 'broker_edit', mutate: async () => 'saved' });
    assert.equal(result.updatesRemaining, null);
  }
  assert.equal(quotas.size, 0);
  assert.equal(logs.length, 0);
});

test('failed mutation rolls back quota reservation and does not create an audit log', async (t) => {
  const { quotas, logs } = installTransactionalModelMocks(t, managerRows());
  await assert.rejects(runEmployeeBrokerUpdate({
    employeeId: employeeA, brokerId: brokerX, action: 'vehicle_add',
    mutate: async () => { throw Object.assign(new Error('validation failed'), { statusCode: 400 }); },
  }), { statusCode: 400 });
  assert.equal(quotas.get(keyOf(employeeA, brokerX)), 0);
  assert.equal(logs.length, 0);
  assert.equal((await runEmployeeBrokerUpdate({
    employeeId: employeeA, brokerId: brokerX, action: 'vehicle_add', mutate: async () => 'saved',
  })).updatesRemaining, 2);
});

test('concurrent requests cannot exceed three successful updates for one Employee and Broker', async (t) => {
  const { quotas, logs } = installTransactionalModelMocks(t, managerRows());
  const attempts = Array.from({ length: 10 }, (_, index) => runEmployeeBrokerUpdate({
    employeeId: employeeA,
    brokerId: brokerX,
    action: index % 2 ? 'activate' : 'vehicle_add',
    mutate: async () => ({ ok: true }),
  }).then(() => true, (error) => {
    assert.equal(error.statusCode, 403);
    assert.match(error.message, /maximum of 3 updates/i);
    return false;
  }));
  const outcomes = await Promise.all(attempts);
  assert.equal(outcomes.filter(Boolean).length, 3);
  assert.equal(quotas.get(keyOf(employeeA, brokerX)), 3);
  assert.equal(logs.length, 3);
});
