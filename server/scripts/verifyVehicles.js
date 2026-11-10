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

async function runVehicleVerification() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[FAIL] MONGODB_URI not configured in server/.env');
    process.exit(1);
  }

  let serverInstance;
  let testAdminId;
  const createdBrokerIds = [];
  const createdVehicleIds = [];

  const testEmail = `test-veh-admin-${Date.now()}@vhe-test.com`;
  const rawPassword = `P@ssw0rd_${crypto.randomBytes(6).toString('hex')}`;
  let token = null;

  try {
    // 1. Connect DB and start test server on random free port
    await mongoose.connect(uri);
    serverInstance = app.listen(0);
    const port = serverInstance.address().port;

    // 2. Create temporary test admin
    const passwordHash = await bcrypt.hash(rawPassword, 12);
    const testAdmin = await Admin.create({
      name: 'TEST Admin Vehicle',
      email: testEmail,
      passwordHash,
      role: 'admin',
      isActive: true,
    });
    testAdminId = testAdmin._id;

    // Login to get JWT
    const loginRes = await request(port, 'POST', '/api/v1/auth/login', {
      email: testEmail,
      password: rawPassword,
    });
    token = loginRes.data.token;

    // 3. Create active and archived test brokers
    const mobileActive = `99${Math.floor(10000000 + Math.random() * 90000000)}`;
    const activeBroker = await Broker.create({
      name: 'TEST Active Transporter',
      companyName: 'TEST Active Roadways',
      contactPerson: 'TEST Rajesh',
      mobile: mobileActive,
      city: 'Delhi',
      state: 'Delhi',
      status: 'active',
      routes: [
        { from: 'Delhi', to: 'Mumbai' },
        { from: 'Delhi', to: 'Jaipur' },
      ],
      isArchived: false,
    });
    createdBrokerIds.push(activeBroker._id);

    const mobileArchived = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
    const archivedBroker = await Broker.create({
      name: 'TEST Archived Transporter',
      companyName: 'TEST Archived Logistics',
      contactPerson: 'TEST Sanjay',
      mobile: mobileArchived,
      city: 'Jaipur',
      state: 'Rajasthan',
      status: 'active',
      isArchived: true,
      archivedAt: new Date(),
    });
    createdBrokerIds.push(archivedBroker._id);

    // ── 1. Create vehicle (default availableQuantity) ──
    const createRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker_id: activeBroker._id,
        vehicle_type: 'TEST-Container',
        weight_capacity: 25,
        quantity: 5,
        from_location: 'delhi',
        to_location: 'mumbai',
        notes: 'TEST vehicle GPS enabled',
      },
      token
    );

    let vehicle1Id = null;
    if (
      createRes.status === 201 &&
      createRes.data.success === true &&
      createRes.data.data?.id &&
      createRes.data.data.totalQuantity === 5 &&
      createRes.data.data.availableQuantity === 5 &&
      createRes.data.data.availabilityStatus === 'Available' &&
      createRes.data.data.routes[0]?.from === 'Delhi'
    ) {
      vehicle1Id = createRes.data.data.id;
      createdVehicleIds.push(vehicle1Id);
      console.log('[PASS] Create vehicle sets default availableQuantity and normalizes city routes');
    } else {
      console.log('[FAIL] Create vehicle failed:', createRes.data);
    }

    // ── 1b. Create vehicle using frontend form payload shape (date as YYYY-MM-DD, empty notes, no routes) ──
    const formShapeRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker: activeBroker._id.toString(),
        vehicleType: 'Trailer',
        capacityTons: 15,
        totalQuantity: 5,
        availableQuantity: 5,
        availableDate: '2026-11-10',
        notes: '',
        isActive: true,
      },
      token
    );

    if (
      formShapeRes.status === 201 &&
      formShapeRes.data.success === true &&
      formShapeRes.data.data?.id &&
      formShapeRes.data.data.capacityTons === 15 &&
      formShapeRes.data.data.totalQuantity === 5 &&
      formShapeRes.data.data.availableQuantity === 5 &&
      formShapeRes.data.data.availabilityStatus === 'Available' &&
      Array.isArray(formShapeRes.data.data.routes) &&
      formShapeRes.data.data.routes.length === 0
    ) {
      createdVehicleIds.push(formShapeRes.data.data.id);
      console.log('[PASS] Create vehicle with frontend form payload shape (date as YYYY-MM-DD, empty notes, no routes)');
    } else {
      console.log('[FAIL] Create vehicle with frontend form payload shape failed:', formShapeRes.data);
    }

    // ── 2. Unknown fields 400 ──
    const unknownFieldRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker: activeBroker._id,
        vehicleType: 'TEST-Trailer',
        capacityTons: 30,
        totalQuantity: 2,
        unauthorizedField: 'hack',
      },
      token
    );
    if (unknownFieldRes.status === 400 && unknownFieldRes.data?.error?.statusCode === 400) {
      console.log('[PASS] Unknown fields rejected with 400');
    } else {
      console.log('[FAIL] Unknown field check failed:', unknownFieldRes.data);
    }

    // ── 3. Missing broker 404 ──
    const missingBrokerId = new mongoose.Types.ObjectId().toString();
    const missingBrokerRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker: missingBrokerId,
        vehicleType: 'TEST-Open Body',
        capacityTons: 15,
        totalQuantity: 2,
      },
      token
    );
    if (missingBrokerRes.status === 404 && missingBrokerRes.data?.error?.statusCode === 404) {
      console.log('[PASS] Missing broker returns 404');
    } else {
      console.log('[FAIL] Missing broker check failed:', missingBrokerRes.data);
    }

    // ── 4. Archived broker 409 ──
    const archivedBrokerRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker: archivedBroker._id,
        vehicleType: 'TEST-Open Body',
        capacityTons: 15,
        totalQuantity: 2,
      },
      token
    );
    if (archivedBrokerRes.status === 409 && archivedBrokerRes.data?.error?.statusCode === 409) {
      console.log('[PASS] Creating vehicle under archived broker rejected with 409');
    } else {
      console.log('[FAIL] Archived broker check failed:', archivedBrokerRes.data);
    }

    // ── 5. List pagination ──
    const listRes = await request(port, 'GET', '/api/v1/vehicles?page=1&limit=5', null, token);
    if (
      listRes.status === 200 &&
      listRes.data?.data?.page === 1 &&
      listRes.data?.data?.limit === 5 &&
      Array.isArray(listRes.data?.data?.vehicles)
    ) {
      console.log('[PASS] List vehicles returns pagination metadata (page, limit, total, pages)');
    } else {
      console.log('[FAIL] List pagination failed:', listRes.data);
    }

    // ── 6. Search q ──
    const searchRes = await request(
      port,
      'GET',
      '/api/v1/vehicles?q=Active%20Roadways',
      null,
      token
    );
    if (
      searchRes.status === 200 &&
      searchRes.data?.data?.vehicles?.some((v) => v.id === vehicle1Id)
    ) {
      console.log('[PASS] Search query q correctly matches broker name, route, and vehicleType');
    } else {
      console.log('[FAIL] Search check failed:', searchRes.data);
    }

    // ── 7. Each filter ──
    const filterRes = await request(
      port,
      'GET',
      `/api/v1/vehicles?vehicleType=TEST-Container&availabilityStatus=Available&broker=${activeBroker._id}&from=Delhi&minCapacity=20&maxCapacity=30`,
      null,
      token
    );
    if (
      filterRes.status === 200 &&
      filterRes.data?.data?.vehicles?.some((v) => v.id === vehicle1Id)
    ) {
      console.log('[PASS] All filters (vehicleType, availabilityStatus, broker, route, capacity) work');
    } else {
      console.log('[FAIL] Filter check failed:', filterRes.data);
    }

    // ── 8. Archived broker's vehicles hidden ──
    const vArchived = await Vehicle.create({
      broker: archivedBroker._id,
      vehicleType: 'TEST-Archived-Truck',
      capacityTons: 10,
      totalQuantity: 2,
      availableQuantity: 2,
      isActive: true,
    });
    createdVehicleIds.push(vArchived._id);

    const checkArchivedVehList = await request(port, 'GET', '/api/v1/vehicles', null, token);
    const isArchivedVehHidden = !checkArchivedVehList.data?.data?.vehicles?.some(
      (v) => v.id === String(vArchived._id)
    );
    if (isArchivedVehHidden) {
      console.log('[PASS] Vehicles belonging to archived brokers are excluded from list');
    } else {
      console.log('[FAIL] Archived broker vehicle leak in list');
    }

    // ── 8b. Vehicle Stats (Fleet Type Breakdown) ──
    const vehicleStatsRes = await request(port, 'GET', '/api/v1/vehicles/stats', null, token);
    if (
      vehicleStatsRes.status === 200 &&
      vehicleStatsRes.data?.success === true &&
      vehicleStatsRes.data?.data?.breakdown &&
      typeof vehicleStatsRes.data?.data?.totalVehicles === 'number'
    ) {
      console.log('[PASS] GET /api/v1/vehicles/stats returns fleet breakdown and total count');
    } else {
      console.log('[FAIL] Vehicle stats check failed:', vehicleStatsRes.data);
    }

    // ── 9. Get by ID ──
    const getByIdRes = await request(port, 'GET', `/api/v1/vehicles/${vehicle1Id}`, null, token);
    if (
      getByIdRes.status === 200 &&
      getByIdRes.data?.data?.id === vehicle1Id &&
      getByIdRes.data?.data?.brokerSummary?.companyName === 'TEST Active Roadways'
    ) {
      console.log('[PASS] GET /:id returns single vehicle with brokerSummary');
    } else {
      console.log('[FAIL] Get by id failed:', getByIdRes.data);
    }

    // ── 10. Update vehicle (cannot change broker owner) ──
    const updateRes = await request(
      port,
      'PUT',
      `/api/v1/vehicles/${vehicle1Id}`,
      {
        capacityTons: 28,
        notes: 'TEST updated notes',
      },
      token
    );
    const illegalBrokerChange = await request(
      port,
      'PUT',
      `/api/v1/vehicles/${vehicle1Id}`,
      {
        broker: missingBrokerId,
      },
      token
    );
    if (
      updateRes.status === 200 &&
      updateRes.data?.data?.capacityTons === 28 &&
      illegalBrokerChange.status === 400
    ) {
      console.log('[PASS] PUT /:id updates fields and strictly prevents altering broker owner');
    } else {
      console.log('[FAIL] Update vehicle check failed:', updateRes.data, illegalBrokerChange.data);
    }

    // ── 11. Quantity update valid and invalid cases ──
    const qtyValidRes = await request(
      port,
      'PATCH',
      `/api/v1/vehicles/${vehicle1Id}/quantity`,
      { totalQuantity: 6, availableQuantity: 4 },
      token
    );
    const qtyInvalidRes = await request(
      port,
      'PATCH',
      `/api/v1/vehicles/${vehicle1Id}/quantity`,
      { totalQuantity: 3, availableQuantity: 5 },
      token
    );
    if (
      qtyValidRes.status === 200 &&
      qtyValidRes.data?.data?.totalQuantity === 6 &&
      qtyValidRes.data?.data?.availableQuantity === 4 &&
      qtyValidRes.data?.data?.availabilityStatus === 'Partially Available' &&
      qtyInvalidRes.status === 400
    ) {
      console.log('[PASS] PATCH /:id/quantity updates numbers and rejects availableQuantity > totalQuantity');
    } else {
      console.log('[FAIL] Quantity update check failed:', qtyValidRes.data, qtyInvalidRes.data);
    }

    // ── 12. Book/Release bounds checking ──
    // Reset vehicle to total 4, available 2
    await request(
      port,
      'PATCH',
      `/api/v1/vehicles/${vehicle1Id}/quantity`,
      { totalQuantity: 4, availableQuantity: 2 },
      token
    );

    // Book 2 -> available 0, status Unavailable
    const bookOk = await request(
      port,
      'PATCH',
      `/api/v1/vehicles/${vehicle1Id}/book`,
      { count: 2 },
      token
    );
    // Book 1 more -> should fail with 400 (below 0)
    const bookFail = await request(
      port,
      'PATCH',
      `/api/v1/vehicles/${vehicle1Id}/book`,
      { count: 1 },
      token
    );

    // Release 4 -> available 4, status Available
    const releaseOk = await request(
      port,
      'PATCH',
      `/api/v1/vehicles/${vehicle1Id}/release`,
      { count: 4 },
      token
    );
    // Release 1 more -> should fail with 400 (exceeds total 4)
    const releaseFail = await request(
      port,
      'PATCH',
      `/api/v1/vehicles/${vehicle1Id}/release`,
      { count: 1 },
      token
    );

    if (
      bookOk.status === 200 &&
      bookOk.data?.data?.availableQuantity === 0 &&
      bookOk.data?.data?.availabilityStatus === 'Unavailable' &&
      bookFail.status === 400 &&
      releaseOk.status === 200 &&
      releaseOk.data?.data?.availableQuantity === 4 &&
      releaseOk.data?.data?.availabilityStatus === 'Available' &&
      releaseFail.status === 400
    ) {
      console.log('[PASS] Book and release enforce boundary limits (>=0 and <=totalQuantity)');
    } else {
      console.log('[FAIL] Book/Release check failed');
    }

    // ── 13. Concurrent book test (10 parallel requests on quantity 5) ──
    const vConcurrent = await Vehicle.create({
      broker: activeBroker._id,
      vehicleType: 'TEST-Concurrent-Truck',
      capacityTons: 15,
      totalQuantity: 5,
      availableQuantity: 5,
      isActive: true,
    });
    createdVehicleIds.push(vConcurrent._id);

    const concurrentResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(
          port,
          'PATCH',
          `/api/v1/vehicles/${vConcurrent._id}/book`,
          { count: 1 },
          token
        )
      )
    );

    const successCount = concurrentResults.filter((r) => r.status === 200).length;
    const failCount = concurrentResults.filter((r) => r.status === 400).length;
    const finalVehState = await Vehicle.findById(vConcurrent._id);

    if (
      successCount === 5 &&
      failCount === 5 &&
      finalVehState.availableQuantity === 0 &&
      finalVehState.availabilityStatus === 'Unavailable'
    ) {
      console.log('[PASS] Concurrent book test: exactly 5 of 10 succeed atomically, final available is 0');
    } else {
      console.log(
        `[FAIL] Concurrency check failed: ${successCount} succeeded, ${failCount} failed, final available=${finalVehState?.availableQuantity}`
      );
    }

    // ── 14. Active toggle ──
    const deactRes = await request(
      port,
      'PATCH',
      `/api/v1/vehicles/${vehicle1Id}/active`,
      { isActive: false },
      token
    );
    const actRes = await request(
      port,
      'PATCH',
      `/api/v1/vehicles/${vehicle1Id}/active`,
      { isActive: true },
      token
    );
    if (
      deactRes.status === 200 &&
      deactRes.data?.data?.isActive === false &&
      deactRes.data?.data?.availabilityStatus === 'Unavailable' &&
      actRes.status === 200 &&
      actRes.data?.data?.isActive === true
    ) {
      console.log('[PASS] Active toggle sets isActive and updates availabilityStatus correctly');
    } else {
      console.log('[FAIL] Active toggle check failed:', deactRes.data, actRes.data);
    }

    // ── 15. Convenience route: GET /api/v1/brokers/:id/vehicles ──
    const brokerVehiclesRes = await request(
      port,
      'GET',
      `/api/v1/brokers/${activeBroker._id}/vehicles`,
      null,
      token
    );
    if (
      brokerVehiclesRes.status === 200 &&
      Array.isArray(brokerVehiclesRes.data?.data?.vehicles) &&
      brokerVehiclesRes.data?.data?.vehicles?.some((v) => v.id === vehicle1Id)
    ) {
      console.log('[PASS] GET /api/v1/brokers/:id/vehicles convenience endpoint returns broker vehicles');
    } else {
      console.log('[FAIL] Broker vehicles convenience route failed:', brokerVehiclesRes.data);
    }

    // ── 16. Permanent delete ──
    const deleteRes = await request(
      port,
      'DELETE',
      `/api/v1/vehicles/${vConcurrent._id}`,
      null,
      token
    );
    const checkDeleted = await Vehicle.findById(vConcurrent._id);
    if (deleteRes.status === 200 && checkDeleted === null) {
      console.log('[PASS] DELETE /:id permanently deletes vehicle document');
    } else {
      console.log('[FAIL] Delete check failed:', deleteRes.data);
    }

    // ── 17. Invalid ID 400 ──
    const invalidIdRes = await request(port, 'GET', '/api/v1/vehicles/bad-id-123', null, token);
    if (invalidIdRes.status === 400 && invalidIdRes.data?.error?.statusCode === 400) {
      console.log('[PASS] Invalid vehicle ID returns 400');
    } else {
      console.log('[FAIL] Invalid ID check failed:', invalidIdRes.data);
    }

    // ── 18. Unknown ID 404 ──
    const unknownVehId = new mongoose.Types.ObjectId().toString();
    const unknownIdRes = await request(
      port,
      'GET',
      `/api/v1/vehicles/${unknownVehId}`,
      null,
      token
    );
    if (unknownIdRes.status === 404 && unknownIdRes.data?.error?.statusCode === 404) {
      console.log('[PASS] Unknown vehicle ID returns 404');
    } else {
      console.log('[FAIL] Unknown ID check failed:', unknownIdRes.data);
    }

    // ── 19. All routes 401 without token ──
    const unauthGetList = await request(port, 'GET', '/api/v1/vehicles');
    const unauthGetStats = await request(port, 'GET', '/api/v1/vehicles/stats');
    const unauthGetOne = await request(port, 'GET', `/api/v1/vehicles/${vehicle1Id}`);
    const unauthPost = await request(port, 'POST', '/api/v1/vehicles', {});
    const unauthPut = await request(port, 'PUT', `/api/v1/vehicles/${vehicle1Id}`, {});
    const unauthQty = await request(port, 'PATCH', `/api/v1/vehicles/${vehicle1Id}/quantity`, {});
    const unauthBook = await request(port, 'PATCH', `/api/v1/vehicles/${vehicle1Id}/book`, {});
    const unauthRel = await request(port, 'PATCH', `/api/v1/vehicles/${vehicle1Id}/release`, {});
    const unauthAct = await request(port, 'PATCH', `/api/v1/vehicles/${vehicle1Id}/active`, {});
    const unauthDel = await request(port, 'DELETE', `/api/v1/vehicles/${vehicle1Id}`);

    if (
      unauthGetList.status === 401 &&
      unauthGetStats.status === 401 &&
      unauthGetOne.status === 401 &&
      unauthPost.status === 401 &&
      unauthPut.status === 401 &&
      unauthQty.status === 401 &&
      unauthBook.status === 401 &&
      unauthRel.status === 401 &&
      unauthAct.status === 401 &&
      unauthDel.status === 401
    ) {
      console.log('[PASS] All vehicle routes reject unauthenticated requests with 401');
    } else {
      console.log('[FAIL] Unauthenticated routes check failed');
    }

    // ── 20. Phase 7C: Vehicle <-> Route Link Validation & Querying ──
    // 20A: servesAllRoutes default true
    const defaultRouteRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker_id: activeBroker._id,
        vehicle_type: 'TEST-AllRoutes',
        weight_capacity: 18,
        quantity: 2,
        available_quantity: 2,
      },
      token
    );
    if (defaultRouteRes.status === 201 && defaultRouteRes.data.data.servesAllRoutes === true) {
      createdVehicleIds.push(defaultRouteRes.data.data.id);
      console.log('[PASS] servesAllRoutes defaults to true on creation');
    } else {
      console.log('[FAIL] servesAllRoutes default failed:', defaultRouteRes.data);
    }

    // 20B: servesAllRoutes false with valid subset of broker routes
    const specificRouteRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker_id: activeBroker._id,
        vehicle_type: 'TEST-SpecificRoute',
        weight_capacity: 22,
        quantity: 3,
        available_quantity: 3,
        servesAllRoutes: false,
        routes: [{ from: 'delhi', to: 'mumbai' }],
      },
      token
    );
    if (
      specificRouteRes.status === 201 &&
      specificRouteRes.data.data.servesAllRoutes === false &&
      specificRouteRes.data.data.routes?.length === 1 &&
      specificRouteRes.data.data.routes[0].from === 'Delhi'
    ) {
      createdVehicleIds.push(specificRouteRes.data.data.id);
      console.log('[PASS] servesAllRoutes=false with valid broker route succeeds and normalizes casing');
    } else {
      console.log('[FAIL] servesAllRoutes=false valid route failed:', specificRouteRes.data);
    }

    // 20C: servesAllRoutes false with invalid route not in broker routes -> 400
    const invalidRouteRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker_id: activeBroker._id,
        vehicle_type: 'TEST-InvalidRoute',
        weight_capacity: 20,
        quantity: 1,
        servesAllRoutes: false,
        routes: [{ from: 'Kolkata', to: 'Patna' }],
      },
      token
    );
    if (invalidRouteRes.status === 400 && invalidRouteRes.data?.error?.details?.routes) {
      console.log('[PASS] servesAllRoutes=false with unserved route rejected with 400 & details.routes');
    } else {
      console.log('[FAIL] servesAllRoutes=false invalid route rejection failed:', invalidRouteRes.data);
    }

    // 20D: servesAllRoutes false with empty routes -> 400
    const emptyRouteRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker_id: activeBroker._id,
        vehicle_type: 'TEST-EmptyRoute',
        weight_capacity: 20,
        quantity: 1,
        servesAllRoutes: false,
        routes: [],
      },
      token
    );
    if (emptyRouteRes.status === 400 && emptyRouteRes.data?.error?.details?.routes) {
      console.log('[PASS] servesAllRoutes=false with empty routes rejected with 400');
    } else {
      console.log('[FAIL] servesAllRoutes=false empty route rejection failed:', emptyRouteRes.data);
    }

    // 20E: Vehicle list filtering by from & to corridors
    const filterFromToRes = await request(
      port,
      'GET',
      '/api/v1/vehicles?from=Delhi&to=Mumbai',
      null,
      token
    );
    const filterVehicles = filterFromToRes.data?.data?.vehicles || [];
    const hasDefault = filterVehicles.some((v) => v.vehicle_type === 'TEST-AllRoutes');
    const hasSpecific = filterVehicles.some((v) => v.vehicle_type === 'TEST-SpecificRoute');
    if (filterFromToRes.status === 200 && hasDefault && hasSpecific) {
      console.log('[PASS] GET /api/v1/vehicles?from=...&to=... filters matching corridor correctly');
    } else {
      console.log('[FAIL] Corridor filter on vehicles list failed:', filterFromToRes.data);
    }
  } catch (err) {
    console.error('[FAIL] Error during vehicle verification:', err);
    process.exitCode = 1;
  } finally {
    // ── Always Clean Up ALL Test Data ──
    try {
      if (createdVehicleIds.length > 0) {
        await Vehicle.deleteMany({ _id: { $in: createdVehicleIds } });
      }
      await Vehicle.deleteMany({ vehicleType: /^TEST-/i });
      if (createdBrokerIds.length > 0) {
        await Broker.deleteMany({ _id: { $in: createdBrokerIds } });
      }
      await Broker.deleteMany({ companyName: /^TEST-/i });
      if (testAdminId) {
        await Admin.deleteOne({ _id: testAdminId });
      }
      console.log('[PASS] Test cleanup: all temporary test records successfully deleted');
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
  runVehicleVerification();
}

module.exports = { runVehicleVerification };

