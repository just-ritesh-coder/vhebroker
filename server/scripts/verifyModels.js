const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const { Broker, Vehicle, Admin } = require('../models');

async function runVerification() {
  const uri = process.env.MONGODB_URI;
  if (!uri || !uri.trim()) {
    console.error('[FAIL] MONGODB_URI not found in server/.env');
    process.exit(1);
  }

  const createdBrokerIds = [];
  const createdVehicleIds = [];

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
    console.log('[PASS] Connected to MongoDB Atlas successfully');

    // ── Check 1: Models Registered ──
    const modelNames = mongoose.modelNames();
    if (['Broker', 'Vehicle', 'Admin'].every((m) => modelNames.includes(m))) {
      console.log('[PASS] All models registered (Broker, Vehicle, Admin)');
    } else {
      console.log('[FAIL] Model registration incomplete:', modelNames);
    }

    // Sync indexes cleanly (drop any conflicting legacy index if present)
    try {
      await Broker.collection.dropIndex('gstin_1').catch(() => {});
    } catch (_) {}
    await Broker.init();
    await Vehicle.init();

    // ── Check 2: Create Test Broker ──
    const testBroker = await Broker.create({
      name: 'TEST-Broker-Alpha',
      companyName: 'TEST-Logistics-Alpha',
      contactPerson: 'TEST-Contact',
      mobile: '9999900001',
      gstin: '07AABCS1429B1ZB',
      city: 'Delhi',
      state: 'Delhi',
      vehicleTypes: ['Container', 'Trailer'],
      routes: [{ from: 'Delhi', to: 'Mumbai' }],
    });
    createdBrokerIds.push(testBroker._id);
    console.log('[PASS] Test Broker created with valid fields and GSTIN');

    // ── Check 3: Vehicle availabilityStatus - "Available" ──
    const vehicleAvailable = await Vehicle.create({
      broker: testBroker._id,
      vehicleType: 'TEST-Container',
      capacityTons: 20,
      totalQuantity: 5,
      availableQuantity: 5,
      isActive: true,
      routes: [{ from: 'Delhi', to: 'Mumbai' }],
    });
    createdVehicleIds.push(vehicleAvailable._id);

    if (vehicleAvailable.availabilityStatus === 'Available') {
      console.log('[PASS] Vehicle availabilityStatus is "Available" (availableQuantity == totalQuantity and isActive)');
    } else {
      console.log(`[FAIL] Expected "Available", got: "${vehicleAvailable.availabilityStatus}"`);
    }

    // ── Check 4: Vehicle availabilityStatus - "Partially Available" ──
    const vehiclePartial = await Vehicle.create({
      broker: testBroker._id,
      vehicleType: 'TEST-Trailer',
      capacityTons: 25,
      totalQuantity: 5,
      availableQuantity: 2,
      isActive: true,
      routes: [{ from: 'Delhi', to: 'Jaipur' }],
    });
    createdVehicleIds.push(vehiclePartial._id);

    if (vehiclePartial.availabilityStatus === 'Partially Available') {
      console.log('[PASS] Vehicle availabilityStatus is "Partially Available" (0 < availableQuantity < totalQuantity)');
    } else {
      console.log(`[FAIL] Expected "Partially Available", got: "${vehiclePartial.availabilityStatus}"`);
    }

    // ── Check 5: Vehicle availabilityStatus - "Unavailable" (availableQuantity == 0) ──
    const vehicleZeroQty = await Vehicle.create({
      broker: testBroker._id,
      vehicleType: 'TEST-OpenBody',
      capacityTons: 10,
      totalQuantity: 3,
      availableQuantity: 0,
      isActive: true,
      routes: [{ from: 'Delhi', to: 'Agra' }],
    });
    createdVehicleIds.push(vehicleZeroQty._id);

    if (vehicleZeroQty.availabilityStatus === 'Unavailable') {
      console.log('[PASS] Vehicle availabilityStatus is "Unavailable" (availableQuantity == 0)');
    } else {
      console.log(`[FAIL] Expected "Unavailable", got: "${vehicleZeroQty.availabilityStatus}"`);
    }

    // ── Check 6: Vehicle availabilityStatus - "Unavailable" (isActive == false) ──
    const vehicleInactive = await Vehicle.create({
      broker: testBroker._id,
      vehicleType: 'TEST-Container',
      capacityTons: 15,
      totalQuantity: 4,
      availableQuantity: 4,
      isActive: false,
      routes: [{ from: 'Delhi', to: 'Kanpur' }],
    });
    createdVehicleIds.push(vehicleInactive._id);

    if (vehicleInactive.availabilityStatus === 'Unavailable') {
      console.log('[PASS] Vehicle availabilityStatus is "Unavailable" (isActive == false even if availableQuantity > 0)');
    } else {
      console.log(`[FAIL] Expected "Unavailable", got: "${vehicleInactive.availabilityStatus}"`);
    }

    // ── Check 7: Duplicate Mobile Rejection ──
    try {
      await Broker.create({
        name: 'TEST-Broker-Duplicate',
        companyName: 'TEST-Company-Dup',
        mobile: '9999900001', // Same mobile as testBroker
      });
      console.log('[FAIL] Duplicate mobile was not rejected');
    } catch (dupErr) {
      if (dupErr.code === 11000 || /duplicate/i.test(dupErr.message)) {
        console.log('[PASS] Duplicate mobile rejected by unique index');
      } else {
        console.log('[FAIL] Unexpected error on duplicate mobile:', dupErr.message);
      }
    }

    // ── Check 8: findOneAndUpdate Hook for availabilityStatus ──
    await Vehicle.findByIdAndUpdate(
      vehicleAvailable._id,
      { $set: { availableQuantity: 1 } },
      { new: true }
    );
    const updatedVehicle = await Vehicle.findById(vehicleAvailable._id);
    if (updatedVehicle.availabilityStatus === 'Partially Available') {
      console.log('[PASS] findOneAndUpdate dynamically recalculates availabilityStatus');
    } else {
      console.log(`[FAIL] Expected "Partially Available" on update, got: "${updatedVehicle.availabilityStatus}"`);
    }

    // ── Check 9: Available quantity cannot exceed total quantity ──
    try {
      await Vehicle.create({
        broker: testBroker._id,
        vehicleType: 'TEST-Invalid',
        capacityTons: 10,
        totalQuantity: 2,
        availableQuantity: 5, // Invalid: 5 > 2
      });
      console.log('[FAIL] Invalid quantity (availableQuantity > totalQuantity) was not rejected');
    } catch (qtyErr) {
      console.log('[PASS] Validation rejects availableQuantity > totalQuantity');
    }
  } catch (err) {
    console.error('[FAIL] Error during model verification:', err.message);
  } finally {
    // ── Clean up all created test records ──
    try {
      if (createdVehicleIds.length > 0) {
        await Vehicle.deleteMany({ _id: { $in: createdVehicleIds } });
      }
      if (createdBrokerIds.length > 0) {
        await Broker.deleteMany({ _id: { $in: createdBrokerIds } });
      }
      // Safety sweep for any orphaned TEST- records
      await Broker.deleteMany({ name: /^TEST-/ });
      await Vehicle.deleteMany({ vehicleType: /^TEST-/ });
      console.log('[PASS] Test cleanup completed: all temporary test records deleted');
    } catch (cleanupErr) {
      console.error('[FAIL] Cleanup error:', cleanupErr.message);
    }

    await mongoose.disconnect();
  }
}

runVerification();
