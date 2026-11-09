const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const http = require('http');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { Admin } = require('../models');
const app = require('../server');

// Helper to make JSON HTTP requests
function request(port, method, pathUrl, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const dataString = body ? JSON.stringify(body) : null;
    const headers = {
      'Content-Type': 'application/json',
    };
    if (dataString) {
      headers['Content-Length'] = Buffer.byteLength(dataString);
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: pathUrl,
        method,
        headers,
      },
      (res) => {
        let responseData = '';
        res.on('data', (chunk) => {
          responseData += chunk;
        });
        res.on('end', () => {
          let parsed;
          try {
            parsed = JSON.parse(responseData);
          } catch (e) {
            parsed = responseData;
          }
          resolve({ status: res.statusCode, data: parsed });
        });
      }
    );

    req.on('error', reject);
    if (dataString) req.write(dataString);
    req.end();
  });
}

async function runAuthVerification() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[FAIL] MONGODB_URI not configured in server/.env');
    process.exit(1);
  }

  let serverInstance;
  let testAdminId;
  const testEmail = `test-admin-${Date.now()}@vhe-test.com`;
  const rawPassword = `P@ssw0rd_${crypto.randomBytes(6).toString('hex')}`;

  try {
    // 1. Connect DB and start test server on random free port
    await mongoose.connect(uri);
    serverInstance = app.listen(0);
    const port = serverInstance.address().port;

    // 2. Create temporary test admin
    const passwordHash = await bcrypt.hash(rawPassword, 12);
    const testAdmin = await Admin.create({
      name: 'TEST Admin',
      email: testEmail,
      passwordHash,
      role: 'admin',
      isActive: true,
    });
    testAdminId = testAdmin._id;

    // ── Check 1: Correct login ──
    const loginRes = await request(port, 'POST', '/api/v1/auth/login', {
      email: testEmail,
      password: rawPassword,
    });

    let token = null;
    if (
      loginRes.status === 200 &&
      loginRes.data.token &&
      loginRes.data.admin &&
      loginRes.data.admin.email === testEmail &&
      loginRes.data.admin.passwordHash === undefined
    ) {
      token = loginRes.data.token;
      console.log('[PASS] Correct login returns 200, JWT token, and admin details (no passwordHash)');
    } else {
      console.log(`[FAIL] Correct login failed: status ${loginRes.status}`);
    }

    // ── Check 2: Wrong password rejected ──
    const wrongPassRes = await request(port, 'POST', '/api/v1/auth/login', {
      email: testEmail,
      password: 'WrongPassword123!',
    });
    if (
      wrongPassRes.status === 401 &&
      wrongPassRes.data?.error?.message === 'Invalid email or password'
    ) {
      console.log('[PASS] Wrong password rejected with 401 and generic message');
    } else {
      console.log(`[FAIL] Wrong password check failed: status ${wrongPassRes.status}`);
    }

    // ── Check 3: Unknown email rejected with identical generic message ──
    const unknownEmailRes = await request(port, 'POST', '/api/v1/auth/login', {
      email: 'nonexistent-admin@example.com',
      password: 'SomeRandomPassword123!',
    });
    if (
      unknownEmailRes.status === 401 &&
      unknownEmailRes.data?.error?.message === 'Invalid email or password'
    ) {
      console.log('[PASS] Unknown email rejected with identical 401 message (no user enumeration)');
    } else {
      console.log(`[FAIL] Unknown email check failed: status ${unknownEmailRes.status}`);
    }

    // ── Check 4: GET /api/v1/auth/me works with valid token ──
    const meRes = await request(port, 'GET', '/api/v1/auth/me', null, token);
    if (
      meRes.status === 200 &&
      meRes.data.admin &&
      meRes.data.admin.email === testEmail
    ) {
      console.log('[PASS] GET /api/v1/auth/me returns authenticated admin profile');
    } else {
      console.log(`[FAIL] GET /me failed: status ${meRes.status}`);
    }

    // ── Check 5: GET /me rejected without token ──
    const noTokenRes = await request(port, 'GET', '/api/v1/auth/me');
    if (noTokenRes.status === 401) {
      console.log('[PASS] GET /api/v1/auth/me rejected with 401 when no token is provided');
    } else {
      console.log(`[FAIL] No token check failed: status ${noTokenRes.status}`);
    }

    // ── Check 6: GET /me rejected with bad / tampered token ──
    const badTokenRes = await request(port, 'GET', '/api/v1/auth/me', null, 'invalid.tampered.token');
    if (badTokenRes.status === 401) {
      console.log('[PASS] GET /api/v1/auth/me rejected with 401 when token is invalid');
    } else {
      console.log(`[FAIL] Bad token check failed: status ${badTokenRes.status}`);
    }

    // ── Check 7: Inactive admin rejected ──
    await Admin.findByIdAndUpdate(testAdminId, { isActive: false });

    // Try login as inactive
    const inactiveLoginRes = await request(port, 'POST', '/api/v1/auth/login', {
      email: testEmail,
      password: rawPassword,
    });
    // Try /me with previous token as inactive
    const inactiveMeRes = await request(port, 'GET', '/api/v1/auth/me', null, token);

    if (inactiveLoginRes.status === 401 && inactiveMeRes.status === 401) {
      console.log('[PASS] Inactive admin rejected on both login and protected routes');
    } else {
      console.log(`[FAIL] Inactive admin check failed (login: ${inactiveLoginRes.status}, me: ${inactiveMeRes.status})`);
    }

    // ── Check 8: Rate limit returns 429 after 5 failed attempts ──
    // We already failed 2 login attempts above (wrong password + unknown email).
    // Let's perform additional failed attempts until rate limit triggers.
    let rateLimited = false;
    for (let i = 0; i < 5; i++) {
      const res = await request(port, 'POST', '/api/v1/auth/login', {
        email: testEmail,
        password: 'FailAttemptPassword!',
      });
      if (res.status === 429) {
        rateLimited = true;
        break;
      }
    }

    if (rateLimited) {
      console.log('[PASS] Login rate limiter blocks excessive failures with 429');
    } else {
      console.log('[FAIL] Rate limit did not return 429 after 5 failures');
    }

    // ── Check 9: POST /api/v1/auth/logout returns success ──
    const logoutRes = await request(port, 'POST', '/api/v1/auth/logout');
    if (logoutRes.status === 200 && logoutRes.data?.success) {
      console.log('[PASS] POST /api/v1/auth/logout succeeds');
    } else {
      console.log(`[FAIL] Logout check failed: status ${logoutRes.status}`);
    }
  } catch (err) {
    console.error('[FAIL] Error during auth verification:', err.message);
  } finally {
    // Clean up temporary test admin
    try {
      if (testAdminId) {
        await Admin.findByIdAndDelete(testAdminId);
      }
      await Admin.deleteMany({ email: /^test-admin-/ });
      console.log('[PASS] Test cleanup: temporary test admin deleted');
    } catch (cleanErr) {
      console.error('[FAIL] Cleanup error:', cleanErr.message);
    }

    if (serverInstance) {
      serverInstance.close();
    }
    await mongoose.disconnect();
  }
}

runAuthVerification();

