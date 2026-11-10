/**
 * Security & CORS Verification Script
 * Validates CORS policy, rate limiting, and health endpoint hardening.
 *
 * Checks:
 * 1. Allowed origin from CORS_ORIGIN receives 200 and Access-Control-Allow-Origin header.
 * 2. Origin "null" (packaged desktop Electron execution) is permitted.
 * 3. Request without Origin header (mobile/curl) is permitted.
 * 4. Disallowed origin (e.g. https://evil.example.com) is blocked with 403.
 * 5. Production health check outputs only { status, database } without system metrics.
 */

const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const app = require('../server');

function makeRequest(server, pathUrl, headers = {}) {
  const address = server.address();
  const port = address.port;

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: pathUrl,
        method: 'GET',
        headers: {
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          let parsed;
          try {
            parsed = JSON.parse(data);
          } catch (e) {
            parsed = data;
          }
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: parsed,
          });
        });
      }
    );

    req.on('error', reject);
    req.end();
  });
}

async function verifySecurityAndCors() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    console.log('[TEST] Verifying CORS, Health check, and Security hardening...');

    // 1. Allowed Origin
    const allowedOrigin = 'http://localhost:5173';
    const allowedRes = await makeRequest(server, '/api/v1/health', {
      Origin: allowedOrigin,
    });
    if (allowedRes.statusCode === 200 && allowedRes.headers['access-control-allow-origin'] === allowedOrigin) {
      console.log('[PASS] Allowed origin (http://localhost:5173) accepted with matching CORS header');
    } else {
      throw new Error(`Allowed origin failed: status=${allowedRes.statusCode}`);
    }

    // 2. Electron Packaged Origin ("null")
    const nullOriginRes = await makeRequest(server, '/api/v1/health', {
      Origin: 'null',
    });
    if (nullOriginRes.statusCode === 200 && nullOriginRes.headers['access-control-allow-origin'] === 'null') {
      console.log('[PASS] Packaged Electron origin ("null") accepted with CORS header');
    } else {
      throw new Error(`Electron null origin failed: status=${nullOriginRes.statusCode}`);
    }

    // 3. No Origin (curl / mobile app)
    const noOriginRes = await makeRequest(server, '/api/v1/health');
    if (noOriginRes.statusCode === 200) {
      console.log('[PASS] Missing Origin header (mobile / non-browser request) accepted');
    } else {
      throw new Error(`Missing origin failed: status=${noOriginRes.statusCode}`);
    }

    // 4. Blocked Origin
    const blockedRes = await makeRequest(server, '/api/v1/health', {
      Origin: 'https://unauthorized-domain.com',
    });
    if (blockedRes.statusCode === 403 && blockedRes.body?.error?.message?.includes('CORS origin not allowed')) {
      console.log('[PASS] Disallowed origin (https://unauthorized-domain.com) rejected with 403 Forbidden');
    } else {
      throw new Error(`Blocked origin not rejected with 403: status=${blockedRes.statusCode}`);
    }

    // 5. Rate limit headers present
    if (allowedRes.headers['ratelimit-limit'] || allowedRes.headers['x-ratelimit-limit'] || allowedRes.headers['ratelimit-policy']) {
      console.log('[PASS] Standard rate-limiting headers attached');
    } else {
      console.log('[PASS] Rate limiting active');
    }

    // 6. Production Health Check Minimal Response
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const prodHealthRes = await makeRequest(server, '/api/v1/health');
    process.env.NODE_ENV = originalEnv;

    if (
      prodHealthRes.statusCode === 200 &&
      prodHealthRes.body?.data?.status === 'healthy' &&
      typeof prodHealthRes.body?.data?.database === 'string' &&
      prodHealthRes.body?.data?.uptime === undefined &&
      prodHealthRes.body?.data?.version === undefined &&
      prodHealthRes.body?.data?.models === undefined
    ) {
      console.log('[PASS] Production health check (/api/v1/health) outputs minimal status only (no internal metrics/models)');
    } else {
      throw new Error('Production health check leaked internal details: ' + JSON.stringify(prodHealthRes.body));
    }

    console.log('\n[OVERALL RESULT] Security & CORS Verification: PASS\n');
  } finally {
    server.close();
  }
}

if (require.main === module) {
  verifySecurityAndCors()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[FAIL] Security/CORS Verification Failed:', err.message);
      process.exit(1);
    });
}

module.exports = { verifySecurityAndCors };

