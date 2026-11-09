const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const http = require('http');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { Admin, Broker, Vehicle } = require('../models');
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
        path: encodeURI(pathUrl),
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

async function runRouteSearchVerification() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[FAIL] MONGODB_URI not configured in server/.env');
    process.exit(1);
  }

  let serverInstance;
  let testAdminId;
  const createdBrokerIds = [];
  const createdVehicleIds = [];

  const testEmail = `test-routesearch-${Date.now()}@vhe-test.com`;
  const rawPassword = `P@ssw0rd_${crypto.randomBytes(6).toString('hex')}`;
  let token = null;

  try {
    // 1. Connect DB and start test server on random free port
    await mongoose.connect(uri);
    serverInstance = app.listen(0);
    const port = serverInstance.address().port;

    // 2. Create temporary test admin and log in
    const passwordHash = await bcrypt.hash(rawPassword, 12);
    const testAdmin = await Admin.create({
      name: 'TEST Admin RouteSearch',
      email: testEmail,
      passwordHash,
      role: 'admin',
      isActive: true,
    });
    testAdminId = testAdmin._id;

    const loginRes = await request(port, 'POST', '/api/v1/auth/login', {
      email: testEmail,
      password: rawPassword,
    });
    token = loginRes.data.token;

    // 3. Create Brokers with defined corridors
    const mobile1 = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
    const b1 = await Broker.create({
      name: 'TEST Delhi-Mumbai Logistics',
      companyName: 'TEST Delhi-Mumbai Logistics',
      mobile: mobile1,
      status: 'active',
      routes: [
        { from: 'Delhi', to: 'Mumbai' },
        { from: 'Delhi', to: 'Jaipur' },
      ],
      isArchived: false,
    });
    createdBrokerIds.push(b1._id);

    const mobile2 = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
    const b2 = await Broker.create({
      name: 'TEST South Freight Express',
      companyName: 'TEST South Freight Express',
      mobile: mobile2,
      status: 'active',
      routes: [{ from: 'Chennai', to: 'Bangalore' }],
      isArchived: false,
    });
    createdBrokerIds.push(b2._id);

    const mobile3 = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
    const b3 = await Broker.create({
      name: 'TEST Archived Partner',
      companyName: 'TEST Archived Partner',
      mobile: mobile3,
      status: 'active',
      routes: [{ from: 'Delhi', to: 'Mumbai' }],
      isArchived: true, // Archived
    });
    createdBrokerIds.push(b3._id);

    // 4. Create Vehicles
    // Vehicle 1A: Container, 25T, available 3 of 3
    const v1A = await Vehicle.create({
      broker: b1._id,
      vehicleType: 'Container',
      capacityTons: 25,
      totalQuantity: 3,
      availableQuantity: 3,
      isActive: true,
    });
    createdVehicleIds.push(v1A._id);

    // Vehicle 1B: Trailer, 35T, available 1 of 2
    const v1B = await Vehicle.create({
      broker: b1._id,
      vehicleType: 'Trailer',
      capacityTons: 35,
      totalQuantity: 2,
      availableQuantity: 1,
      isActive: true,
    });
    createdVehicleIds.push(v1B._id);

    // Vehicle 2: Open Body, 15T, available 5 of 5 (South route)
    const v2 = await Vehicle.create({
      broker: b2._id,
      vehicleType: 'Open Body',
      capacityTons: 15,
      totalQuantity: 5,
      availableQuantity: 5,
      isActive: true,
    });
    createdVehicleIds.push(v2._id);

    // Vehicle 3: under archived broker
    const v3 = await Vehicle.create({
      broker: b3._id,
      vehicleType: 'Container',
      capacityTons: 20,
      totalQuantity: 2,
      availableQuantity: 2,
      isActive: true,
    });
    createdVehicleIds.push(v3._id);

    // ── Test 1: Match Route by Corridor (Delhi -> Mumbai) ──
    const searchRes1 = await request(
      port,
      'GET',
      '/api/v1/routes/search?from=delhi&to=mumbai',
      null,
      token
    );

    const results1 = searchRes1.data?.data?.results || [];
    const hasV1A = results1.some((r) => String(r.id) === String(v1A._id));
    const hasV1B = results1.some((r) => String(r.id) === String(v1B._id));
    const hasV2 = results1.some((r) => String(r.id) === String(v2._id));
    const hasV3Archived = results1.some((r) => String(r.id) === String(v3._id));

    if (
      searchRes1.status === 200 &&
      hasV1A &&
      hasV1B &&
      !hasV2 &&
      !hasV3Archived
    ) {
      console.log('[PASS] Route Search matches broker corridors (Delhi -> Mumbai) and excludes non-corridor/archived brokers');
    } else {
      console.log('[FAIL] Corridor match check failed:', searchRes1.data);
    }

    // ── Test 2: Required Quantity integration ──
    const searchResQty = await request(
      port,
      'GET',
      '/api/v1/routes/search?from=Delhi&to=Mumbai&required_quantity=2',
      null,
      token
    );
    const resultsQty = searchResQty.data?.data?.results || [];
    const item1A = resultsQty.find((r) => String(r.id) === String(v1A._id));
    const item1B = resultsQty.find((r) => String(r.id) === String(v1B._id));

    if (
      searchResQty.status === 200 &&
      item1A &&
      item1A.isQuantitySufficient === true &&
      item1B &&
      item1B.isQuantitySufficient === false &&
      resultsQty[0]?.id === String(v1A._id) // Sufficient quantity sorted to top
    ) {
      console.log('[PASS] Required quantity matches correctly: prioritizes vehicles with sufficient quantity (>= reqQty)');
    } else {
      console.log('[FAIL] Required quantity check failed:', resultsQty);
    }

    // ── Test 3: Weight Capacity filter ──
    const searchResWeight = await request(
      port,
      'GET',
      '/api/v1/routes/search?from=Delhi&to=Mumbai&weight=30',
      null,
      token
    );
    const resultsWeight = searchResWeight.data?.data?.results || [];
    if (
      searchResWeight.status === 200 &&
      resultsWeight.some((r) => String(r.id) === String(v1B._id)) &&
      !resultsWeight.some((r) => String(r.id) === String(v1A._id))
    ) {
      console.log('[PASS] Weight capacity filter matches vehicles >= minCapacity (30T)');
    } else {
      console.log('[FAIL] Weight filter check failed:', resultsWeight);
    }

    // ── Test 4: Vehicle Type filter ──
    const searchResType = await request(
      port,
      'GET',
      '/api/v1/routes/search?from=Delhi&to=Mumbai&vehicle_type=Container',
      null,
      token
    );
    const resultsType = searchResType.data?.data?.results || [];
    if (
      searchResType.status === 200 &&
      resultsType.some((r) => String(r.id) === String(v1A._id)) &&
      !resultsType.some((r) => String(r.id) === String(v1B._id))
    ) {
      console.log('[PASS] Vehicle type filter matches specific type (Container)');
    } else {
      console.log('[FAIL] Vehicle type filter check failed:', resultsType);
    }

    // ── Test 5: Route Search requires authentication (401) ──
    const unauthSearch = await request(
      port,
      'GET',
      '/api/v1/routes/search?from=Delhi&to=Mumbai'
    );
    if (unauthSearch.status === 401) {
      console.log('[PASS] Route Search rejects unauthenticated request with 401');
    } else {
      console.log('[FAIL] Unauthenticated route search check failed:', unauthSearch.status);
    }

  } catch (err) {
    console.error('[FAIL] Error during route search verification:', err);
    process.exitCode = 1;
  } finally {
    // ── Clean Up All Test Data ──
    try {
      if (createdVehicleIds.length > 0) {
        await Vehicle.deleteMany({ _id: { $in: createdVehicleIds } });
      }
      if (createdBrokerIds.length > 0) {
        await Broker.deleteMany({ _id: { $in: createdBrokerIds } });
      }
      await Broker.deleteMany({ companyName: /^TEST/i });
      if (testAdminId) {
        await Admin.deleteOne({ _id: testAdminId });
      }
      console.log('[PASS] Test cleanup: all temporary route search records deleted successfully');
    } catch (cleanErr) {
      console.error('[FAIL] Cleanup error:', cleanErr);
    }

    if (serverInstance) {
      serverInstance.close();
    }
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  runRouteSearchVerification();
}

module.exports = { runRouteSearchVerification };

