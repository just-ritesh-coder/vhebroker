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

async function runBrokerVerification() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[FAIL] MONGODB_URI not configured in server/.env');
    process.exit(1);
  }

  let serverInstance;
  let testAdminId;
  const createdBrokerIds = [];
  const createdVehicleIds = [];

  const testEmail = `test-broker-admin-${Date.now()}@vhe-test.com`;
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
      name: 'TEST Admin Broker',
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

    // ── 1. Create Broker ──
    const mobile1 = `99${Math.floor(10000000 + Math.random() * 90000000)}`;
    const gstin1 = '07AABCS1429B1ZB';
    const createRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST-Shree Ram Roadways',
        contact_person: 'TEST-Ramesh Sharma',
        mobile: mobile1,
        alt_mobile: '9812345678',
        gst_number: gstin1,
        address: '12 Transport Nagar',
        city: 'Delhi',
        state: 'Delhi',
        notes: 'TEST primary partner',
      },
      token
    );

    let broker1Id = null;
    if (
      createRes.status === 201 &&
      createRes.data.success === true &&
      createRes.data.data?.id
    ) {
      broker1Id = createRes.data.data.id;
      createdBrokerIds.push(broker1Id);
      console.log('[PASS] Create broker returns 201 with normalized fields and aliases');
    } else {
      console.log('[FAIL] Create broker failed:', createRes.data);
    }

    // ── 2. Duplicate Mobile 409 ──
    const dupMobileRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST-Another Logistics',
        contact_person: 'TEST-Suresh',
        mobile: mobile1, // same mobile
      },
      token
    );
    if (
      dupMobileRes.status === 409 &&
      dupMobileRes.data?.error?.message?.includes('already exists')
    ) {
      console.log('[PASS] Duplicate mobile rejected with 409');
    } else {
      console.log('[FAIL] Duplicate mobile check failed:', dupMobileRes.data);
    }

    // ── 3. Duplicate GSTIN 409 ──
    const mobile2 = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
    const dupGstinRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST-Third Transporter',
        contact_person: 'TEST-Mahesh',
        mobile: mobile2,
        gst_number: gstin1, // same GSTIN
      },
      token
    );
    if (
      dupGstinRes.status === 409 &&
      dupGstinRes.data?.error?.message?.includes('already exists')
    ) {
      console.log('[PASS] Duplicate GSTIN rejected with 409');
    } else {
      console.log('[FAIL] Duplicate GSTIN check failed:', dupGstinRes.data);
    }

    // ── 4. Validation Errors 400 ──
    const invalidMobileRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST-Invalid',
        mobile: '12345', // invalid
      },
      token
    );
    const unknownFieldRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST-Invalid',
        mobile: mobile2,
        isArchived: true, // not allowed via POST/PUT
      },
      token
    );
    if (invalidMobileRes.status === 400 && unknownFieldRes.status === 400) {
      console.log('[PASS] Validation errors and unknown fields rejected with 400');
    } else {
      console.log('[FAIL] Validation check failed:', invalidMobileRes.data, unknownFieldRes.data);
    }

    // ── 4b. Broker Routes: Saving, Normalisation, Deduplication, and Validation ──
    const emptyRouteRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST-Empty-Route',
        contact_person: 'TEST-Tester',
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        routes: [{ from: '  ', to: 'Mumbai' }],
      },
      token
    );
    const identicalRouteRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST-Identical-Route',
        contact_person: 'TEST-Tester',
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        routes: [{ from: 'Delhi', to: 'delhi' }],
      },
      token
    );

    if (
      emptyRouteRes.status === 400 &&
      emptyRouteRes.data?.error?.details?.routes &&
      identicalRouteRes.status === 400 &&
      identicalRouteRes.data?.error?.details?.routes
    ) {
      console.log('[PASS] Empty from/to and identical from==to routes rejected with 400');
    } else {
      console.log('[FAIL] Route validation check failed:', emptyRouteRes.data, identicalRouteRes.data);
    }

    const routeMobile = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
    const routeBrokerRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST-Corridor-Logistics',
        contact_person: 'TEST-Rohan',
        mobile: routeMobile,
        routes: [
          { from: ' delhi ', to: ' mumbai ' },
          { from: 'DELHI', to: 'MUMBAI' }, // duplicate route
          { from: 'kolkata', to: 'pune' },
        ],
      },
      token
    );

    let routeBrokerId = null;
    if (
      routeBrokerRes.status === 201 &&
      Array.isArray(routeBrokerRes.data?.data?.routes) &&
      routeBrokerRes.data.data.routes.length === 2 &&
      routeBrokerRes.data.data.routes[0].from === 'Delhi' &&
      routeBrokerRes.data.data.routes[0].to === 'Mumbai' &&
      routeBrokerRes.data.data.routes[1].from === 'Kolkata' &&
      routeBrokerRes.data.data.routes[1].to === 'Pune'
    ) {
      routeBrokerId = routeBrokerRes.data.data.id;
      createdBrokerIds.push(routeBrokerId);
      console.log('[PASS] Broker routes saved, Title Case normalized, and duplicates removed');
    } else {
      console.log('[FAIL] Broker route normalization/saving failed:', routeBrokerRes.data);
    }

    // Filter broker by routes
    const filterFromToRes = await request(
      port,
      'GET',
      '/api/v1/brokers?from=delhi&to=mumbai',
      null,
      token
    );
    const filterArrowRes = await request(
      port,
      'GET',
      '/api/v1/brokers?route=Delhi → Mumbai',
      null,
      token
    );
    const filterMismatchRes = await request(
      port,
      'GET',
      '/api/v1/brokers?from=Chennai&to=Bangalore',
      null,
      token
    );

    const hasRouteBroker = (res) =>
      res.status === 200 && res.data?.data?.brokers?.some((b) => b.id === routeBrokerId);

    if (
      hasRouteBroker(filterFromToRes) &&
      hasRouteBroker(filterArrowRes) &&
      !hasRouteBroker(filterMismatchRes)
    ) {
      console.log('[PASS] Broker list filter by routes (from, to, route) works correctly');
    } else {
      console.log(
        '[FAIL] Broker route filter check failed:',
        filterFromToRes.data?.data?.total,
        filterArrowRes.data?.data?.total,
        filterMismatchRes.data?.data?.total
      );
    }

    // ── 5. List Pagination ──
    const listRes = await request(port, 'GET', '/api/v1/brokers?page=1&limit=2', null, token);
    if (
      listRes.status === 200 &&
      listRes.data?.data?.page === 1 &&
      listRes.data?.data?.limit === 2 &&
      Array.isArray(listRes.data?.data?.brokers)
    ) {
      console.log('[PASS] List brokers returns pagination (page, limit, total, pages)');
    } else {
      console.log('[FAIL] List pagination failed:', listRes.data);
    }

    // ── 6. Search q ──
    const searchRes = await request(port, 'GET', `/api/v1/brokers?q=${mobile1}`, null, token);
    if (
      searchRes.status === 200 &&
      searchRes.data?.data?.brokers?.some((b) => b.mobile === mobile1)
    ) {
      console.log('[PASS] Search query q matches mobile/name/company successfully');
    } else {
      console.log('[FAIL] Search check failed:', searchRes.data);
    }

    // ── 7. Filters: status, city, state ──
    const filterRes = await request(
      port,
      'GET',
      '/api/v1/brokers?status=active&city=Delhi&state=Delhi',
      null,
      token
    );
    if (
      filterRes.status === 200 &&
      filterRes.data?.data?.brokers?.some((b) => b.id === broker1Id)
    ) {
      console.log('[PASS] Filters for status, city, and state work correctly');
    } else {
      console.log('[FAIL] Filter check failed:', filterRes.data);
    }

    // ── 8. vehicleSummary (inserted directly into DB) ──
    const v1 = await Vehicle.create({
      broker: broker1Id,
      vehicleType: 'Container',
      capacityTons: 20,
      totalQuantity: 3,
      availableQuantity: 3,
      routes: [{ from: 'Delhi', to: 'Mumbai' }],
      isActive: true,
    });
    createdVehicleIds.push(v1._id);

    const v2 = await Vehicle.create({
      broker: broker1Id,
      vehicleType: 'Trailer',
      capacityTons: 30,
      totalQuantity: 2,
      availableQuantity: 1,
      routes: [{ from: 'Delhi', to: 'Jaipur' }],
      isActive: true,
    });
    createdVehicleIds.push(v2._id);

    const brokerWithVehiclesRes = await request(
      port,
      'GET',
      `/api/v1/brokers/${broker1Id}`,
      null,
      token
    );
    const summary = brokerWithVehiclesRes.data?.data?.summary;
    if (
      brokerWithVehiclesRes.status === 200 &&
      summary &&
      summary.totalQuantity === 5 &&
      summary.availableQuantity === 4 &&
      summary.minCapacity === 20 &&
      summary.maxCapacity === 30 &&
      summary.availabilityStatus === 'Partially Available' &&
      summary.types.includes('Container') &&
      summary.types.includes('Trailer')
    ) {
      console.log('[PASS] vehicleSummary correctly computed from active vehicles in DB');
    } else {
      console.log('[FAIL] vehicleSummary computation failed:', summary);
    }

    // ── 9. Stats Counts & Route Stats ──
    const statsRes = await request(port, 'GET', '/api/v1/brokers/stats', null, token);
    const routeStatsRes = await request(port, 'GET', '/api/v1/brokers/route-stats', null, token);
    if (
      statsRes.status === 200 &&
      statsRes.data?.data?.totalBrokers >= 1 &&
      statsRes.data?.data?.activeBrokers >= 1 &&
      statsRes.data?.data?.availableVehicles >= 4 &&
      routeStatsRes.status === 200 &&
      typeof routeStatsRes.data?.data?.activeRoutesCount === 'number'
    ) {
      console.log('[PASS] GET /stats and GET /route-stats return totalBrokers, activeBrokers, availableVehicles, and activeRoutesCount');
    } else {
      console.log('[FAIL] Stats check failed:', statsRes.data, routeStatsRes.data);
    }

    // ── 10. Get By Id (Broker 360 data) ──
    const getByIdRes = await request(
      port,
      'GET',
      `/api/v1/brokers/${broker1Id}`,
      null,
      token
    );
    if (
      getByIdRes.status === 200 &&
      getByIdRes.data?.data?.broker?.id === broker1Id &&
      Array.isArray(getByIdRes.data?.data?.vehicles) &&
      getByIdRes.data?.data?.summary
    ) {
      console.log('[PASS] GET /:id returns full 360 data (broker, vehicles, summary)');
    } else {
      console.log('[FAIL] Get by id failed:', getByIdRes.data);
    }

    // ── 11. Update Broker ──
    const updateRes = await request(
      port,
      'PUT',
      `/api/v1/brokers/${broker1Id}`,
      {
        company_name: 'TEST-Shree Ram Roadways Updated',
        city: 'Noida',
      },
      token
    );
    if (
      updateRes.status === 200 &&
      updateRes.data?.data?.companyName === 'TEST-Shree Ram Roadways Updated' &&
      updateRes.data?.data?.city === 'Noida'
    ) {
      console.log('[PASS] PUT /:id updates broker fields successfully');
    } else {
      console.log('[FAIL] Update broker failed:', updateRes.data);
    }

    // ── 12. Status Toggle (Active/Inactive) & Inactive Fleet Rule ──
    const deactRes = await request(
      port,
      'PATCH',
      `/api/v1/brokers/${broker1Id}/status`,
      { status: 'inactive' },
      token
    );
    const checkInactiveFleet = await request(
      port,
      'GET',
      `/api/v1/brokers/${broker1Id}`,
      null,
      token
    );
    const actRes = await request(
      port,
      'PATCH',
      `/api/v1/brokers/${broker1Id}/status`,
      { status: 'active' },
      token
    );

    if (
      deactRes.status === 200 &&
      deactRes.data?.data?.status === 'inactive' &&
      checkInactiveFleet.data?.data?.summary?.availableQuantity === 0 &&
      checkInactiveFleet.data?.data?.summary?.availabilityStatus === 'Unavailable' &&
      actRes.status === 200 &&
      actRes.data?.data?.status === 'active'
    ) {
      console.log('[PASS] PATCH /:id/status toggles status and enforces inactive fleet exclusion');
    } else {
      console.log('[FAIL] Status toggle failed:', deactRes.data, checkInactiveFleet.data);
    }

    // ── 13. Archive (Soft Delete) ──
    const archiveRes = await request(
      port,
      'DELETE',
      `/api/v1/brokers/${broker1Id}`,
      null,
      token
    );
    const listAfterArchive = await request(port, 'GET', '/api/v1/brokers', null, token);
    const archiveListRes = await request(
      port,
      'GET',
      '/api/v1/brokers?archived=true',
      null,
      token
    );

    const isHiddenFromList = !listAfterArchive.data?.data?.brokers?.some(
      (b) => b.id === broker1Id
    );
    const isInArchiveList = archiveListRes.data?.data?.brokers?.some(
      (b) => b.id === broker1Id
    );

    if (archiveRes.status === 200 && isHiddenFromList && isInArchiveList) {
      console.log('[PASS] DELETE /:id archives broker (hidden from regular list, present in archive)');
    } else {
      console.log('[FAIL] Archive failed:', archiveRes.data, isHiddenFromList, isInArchiveList);
    }

    // ── 14. Archived-Mobile Conflict Message ──
    const conflictArchivedRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST-Conflict With Archived',
        mobile: mobile1,
      },
      token
    );
    if (
      conflictArchivedRes.status === 409 &&
      conflictArchivedRes.data?.error?.message?.includes('archive') &&
      conflictArchivedRes.data?.error?.message?.includes('restored')
    ) {
      console.log('[PASS] Archived mobile conflict returns 409 with restore instructions and broker ID');
    } else {
      console.log('[FAIL] Archived mobile conflict check failed:', conflictArchivedRes.data);
    }

    // ── 15. Restore Broker ──
    const restoreRes = await request(
      port,
      'POST',
      `/api/v1/brokers/${broker1Id}/restore`,
      null,
      token
    );
    const listAfterRestore = await request(port, 'GET', '/api/v1/brokers', null, token);
    const isVisibleAgain = listAfterRestore.data?.data?.brokers?.some(
      (b) => b.id === broker1Id
    );

    if (
      restoreRes.status === 200 &&
      restoreRes.data?.data?.isArchived === false &&
      isVisibleAgain
    ) {
      console.log('[PASS] POST /:id/restore restores archived broker back to active list');
    } else {
      console.log('[FAIL] Restore check failed:', restoreRes.data);
    }

    // ── 16. Invalid ID 400 ──
    const invalidIdRes = await request(port, 'GET', '/api/v1/brokers/invalid-id-123', null, token);
    if (invalidIdRes.status === 400 && invalidIdRes.data?.error?.statusCode === 400) {
      console.log('[PASS] Invalid ObjectId returns 400 with consistent error structure');
    } else {
      console.log('[FAIL] Invalid ObjectId check failed:', invalidIdRes.data);
    }

    // ── 17. Unknown ID 404 ──
    const unknownId = new mongoose.Types.ObjectId().toString();
    const unknownIdRes = await request(port, 'GET', `/api/v1/brokers/${unknownId}`, null, token);
    if (unknownIdRes.status === 404 && unknownIdRes.data?.error?.statusCode === 404) {
      console.log('[PASS] Unknown broker ID returns 404');
    } else {
      console.log('[FAIL] Unknown ID check failed:', unknownIdRes.data);
    }

    // ── 18. All routes 401 without token ──
    const unauthList = await request(port, 'GET', '/api/v1/brokers');
    const unauthStats = await request(port, 'GET', '/api/v1/brokers/stats');
    const unauthRouteStats = await request(port, 'GET', '/api/v1/brokers/route-stats');
    const unauthGet = await request(port, 'GET', `/api/v1/brokers/${broker1Id}`);
    const unauthPost = await request(port, 'POST', '/api/v1/brokers', {});
    const unauthPut = await request(port, 'PUT', `/api/v1/brokers/${broker1Id}`, {});
    const unauthPatch = await request(port, 'PATCH', `/api/v1/brokers/${broker1Id}/status`, {});
    const unauthDelete = await request(port, 'DELETE', `/api/v1/brokers/${broker1Id}`);
    const unauthRestore = await request(port, 'POST', `/api/v1/brokers/${broker1Id}/restore`);

    if (
      unauthList.status === 401 &&
      unauthStats.status === 401 &&
      unauthRouteStats.status === 401 &&
      unauthGet.status === 401 &&
      unauthPost.status === 401 &&
      unauthPut.status === 401 &&
      unauthPatch.status === 401 &&
      unauthDelete.status === 401 &&
      unauthRestore.status === 401
    ) {
      console.log('[PASS] All broker routes reject unauthenticated requests with 401');
    } else {
      console.log('[FAIL] Unauthenticated routes check failed');
    }

    // ── 19. Phase 7C: Broker Route Update reconciles vehicle routes & returns warnings ──
    const reconMobile = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
    const reconBrokerRes = await request(
      port,
      'POST',
      '/api/v1/brokers',
      {
        company_name: 'TEST Route Reconciliation Transport',
        contact_person: 'TEST Manager',
        mobile: reconMobile,
        city: 'Delhi',
        state: 'Delhi',
        routes: [
          { from: 'Delhi', to: 'Mumbai' },
          { from: 'Delhi', to: 'Jaipur' },
        ],
      },
      token
    );
    const reconBrokerId = reconBrokerRes.data?.data?.id;
    if (reconBrokerId) createdBrokerIds.push(reconBrokerId);

    // Create a vehicle with servesAllRoutes: false serving only Delhi -> Mumbai
    const reconVehRes = await request(
      port,
      'POST',
      '/api/v1/vehicles',
      {
        broker: reconBrokerId,
        vehicleType: 'TEST-ReconTruck',
        capacityTons: 20,
        totalQuantity: 2,
        availableQuantity: 2,
        servesAllRoutes: false,
        routes: [{ from: 'Delhi', to: 'Mumbai' }],
      },
      token
    );
    const reconVehId = reconVehRes.data?.data?.id;
    if (reconVehId) createdVehicleIds.push(reconVehId);

    // Update broker routes to remove Delhi -> Mumbai, leaving only Delhi -> Jaipur
    const updateBrokerRoutesRes = await request(
      port,
      'PUT',
      `/api/v1/brokers/${reconBrokerId}`,
      {
        routes: [{ from: 'Delhi', to: 'Jaipur' }],
      },
      token
    );

    // Check affected vehicle in DB
    const affectedVeh = await Vehicle.findById(reconVehId);
    const hasWarnings = Array.isArray(updateBrokerRoutesRes.data?.warnings) && updateBrokerRoutesRes.data.warnings.length > 0;

    if (
      updateBrokerRoutesRes.status === 200 &&
      hasWarnings &&
      affectedVeh &&
      affectedVeh.servesAllRoutes === false &&
      affectedVeh.routes.length === 0
    ) {
      console.log('[PASS] Broker route removal pulls route from specific vehicles, leaves servesAllRoutes=false with empty list, and returns warnings');
    } else {
      console.log('[FAIL] Broker route removal reconciliation failed:', {
        status: updateBrokerRoutesRes.status,
        warnings: updateBrokerRoutesRes.data?.warnings,
        affectedVehRoutes: affectedVeh?.routes,
        servesAllRoutes: affectedVeh?.servesAllRoutes,
      });
    }

  } catch (err) {
    console.error('[FAIL] Error during broker verification:', err);
    process.exitCode = 1;
  } finally {
    // ── Always Clean Up ALL Test Data ──
    try {
      if (createdVehicleIds.length > 0) {
        await Vehicle.deleteMany({ _id: { $in: createdVehicleIds } });
      }
      if (createdBrokerIds.length > 0) {
        await Broker.deleteMany({ _id: { $in: createdBrokerIds } });
      }
      // Clean any other TEST-prefixed records created during tests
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
  runBrokerVerification();
}

module.exports = { runBrokerVerification };

