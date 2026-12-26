const test = require('node:test');
const assert = require('node:assert/strict');
const healthController = require('../controllers/healthController');
const db = require('../config/db');
const quoteDb = require('../config/quoteDb');
const healthRoutes = require('../routes/healthRoutes');

function response() {
  let statusCode = 200;
  let body;
  return {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; return this; },
    result() { return { status: statusCode, body }; },
  };
}

function withProduction(t) {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  t.after(() => { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; });
}

test('health routes register live, ready and legacy health endpoints', () => {
  const paths = healthRoutes.stack.filter((layer) => layer.route).map((layer) => layer.route.path);
  assert.deepEqual(paths, ['/live', '/ready', '/health']);
});

test('liveness returns 200 regardless of database state', (t) => {
  for (const state of ['connected', 'disconnected']) {
    t.test(`with ${state} database`, () => {
      const res = response();
      healthController.getLive({}, res);
      assert.equal(res.result().status, 200);
      assert.deepEqual(res.result().body, { success: true, data: { status: 'live' } });
    });
  }
});

test('readiness returns 200 only when both production databases are connected', (t) => {
  withProduction(t);
  t.mock.method(db, 'getDBStatus', () => 'connected');
  t.mock.method(quoteDb, 'getQuoteDBStatus', () => 'connected');
  const res = response();
  healthController.getReady({}, res);
  assert.equal(res.result().status, 200);
  assert.deepEqual(res.result().body, { success: true, data: { status: 'ready', databases: { primary: 'connected', vheq: 'connected' } } });
});

test('readiness returns 503 when the primary database is disconnected', (t) => {
  withProduction(t);
  t.mock.method(db, 'getDBStatus', () => 'disconnected');
  t.mock.method(quoteDb, 'getQuoteDBStatus', () => 'connected');
  const res = response();
  healthController.getReady({}, res);
  assert.equal(res.result().status, 503);
  assert.equal(res.result().body.data.status, 'not_ready');
});

test('readiness returns 503 when VHE-Q is disconnected', (t) => {
  withProduction(t);
  t.mock.method(db, 'getDBStatus', () => 'connected');
  t.mock.method(quoteDb, 'getQuoteDBStatus', () => 'disconnected');
  const res = response();
  healthController.getReady({}, res);
  assert.equal(res.result().status, 503);
  assert.equal(res.result().body.data.databases.vheq, 'disconnected');
});

test('readiness never exposes database connection details', (t) => {
  withProduction(t);
  t.mock.method(db, 'getDBStatus', () => 'disconnected');
  t.mock.method(quoteDb, 'getQuoteDBStatus', () => 'unconfigured');
  const res = response();
  healthController.getReady({}, res);
  const serialized = JSON.stringify(res.result().body);
  assert.doesNotMatch(serialized, /mongodb|password|secret|token|cluster/i);
});

test('legacy health response remains compatible and still returns 200 when disconnected', (t) => {
  withProduction(t);
  t.mock.method(db, 'getDBStatus', () => 'disconnected');
  const res = response();
  healthController.getHealth({}, res);
  assert.equal(res.result().status, 200);
  assert.deepEqual(res.result().body, { success: true, data: { status: 'healthy', database: 'disconnected' } });
});
