/**
 * Backup and Restore Verification Script
 * Validates the backup export, gzip compression, and restore cycle.
 *
 * Test Lifecycle:
 * 1. Seeds temporary TEST data in live DB (Admin, Broker, Vehicle).
 * 2. Runs backup script to produce a timestamped .json.gz archive.
 * 3. Restores into target database "TEST-restore-check" (or isolated test collections if Atlas RBAC restricts to vhe_tbms).
 * 4. Compares document counts and verifies data integrity.
 * 5. Cleans up restored test database/collections.
 * 6. Deletes the temporary TEST data from live DB.
 * 7. Removes the temporary test backup file.
 */

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { runBackup } = require('./backup');
const { runRestore } = require('./restore');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { Admin, Broker, Vehicle } = require('../models');

function buildTargetUri(baseUri, targetDbName) {
  const parsed = new URL(baseUri.replace(/^mongodb\+srv:\/\//, 'http://').replace(/^mongodb:\/\//, 'http://'));
  const isSrv = baseUri.startsWith('mongodb+srv://');
  const protocol = isSrv ? 'mongodb+srv://' : 'mongodb://';
  const auth = parsed.username ? `${parsed.username}:${parsed.password}@` : '';
  const host = parsed.host;
  const searchParams = parsed.search ? parsed.search : '';
  return `${protocol}${auth}${host}/${targetDbName}${searchParams}`;
}

async function verifyBackupRestore() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[FAIL] MONGODB_URI not configured.');
    process.exit(1);
  }

  console.log('[TEST] Connecting to database for backup/restore test...');
  await mongoose.connect(uri);

  let testAdmin = null;
  let testBroker = null;
  let testVehicle = null;
  let backupResult = null;
  let usedPrefix = false;

  try {
    // 1. Seed TEST data
    testAdmin = await Admin.create({
      name: 'TEST Backup Admin',
      email: `test-backup-${Date.now()}@example.com`,
      passwordHash: '$2a$10$abcdefghijklmnopqrstuvwxyz123456',
      role: 'admin',
    });

    testBroker = await Broker.create({
      name: 'TEST Backup Transporter',
      companyName: 'TEST Backup Corp',
      mobile: `99${Date.now().toString().slice(-8)}`,
      city: 'Delhi',
      state: 'Delhi',
      routes: [{ from: 'Delhi', to: 'Jaipur' }],
      status: 'active',
    });

    testVehicle = await Vehicle.create({
      broker: testBroker._id,
      vehicleType: 'TEST-Backup-Truck',
      capacityTons: 25,
      totalQuantity: 2,
      availableQuantity: 2,
      availableDate: new Date(),
      status: 'Available',
    });

    console.log('[PASS] Test records seeded successfully');

    // 2. Run backup
    backupResult = await runBackup({ silent: true });
    if (!backupResult || !backupResult.filePath || !fs.existsSync(backupResult.filePath)) {
      throw new Error('Backup file was not created.');
    }
    console.log(`[PASS] Backup file created: ${backupResult.fileName}`);

    // 3. Attempt restore into target DB: TEST-restore-check
    const targetDbName = 'TEST-restore-check';
    let restoreResult;

    try {
      restoreResult = await runRestore(backupResult.filePath, targetDbName, {
        silent: true,
        autoConfirm: true,
      });

      // 4. Verify counts in restored DB
      const targetUri = buildTargetUri(uri, targetDbName);
      const restoredConn = await mongoose.createConnection(targetUri).asPromise();
      try {
        const restoredAdmins = await restoredConn.db.collection('admins').countDocuments();
        const restoredBrokers = await restoredConn.db.collection('brokers').countDocuments();
        const restoredVehicles = await restoredConn.db.collection('vehicles').countDocuments();

        if (
          restoredAdmins !== backupResult.counts.admins ||
          restoredBrokers !== backupResult.counts.brokers ||
          restoredVehicles !== backupResult.counts.vehicles
        ) {
          throw new Error('Count mismatch in restored database');
        }
        console.log(`[PASS] Restored into "${targetDbName}" and verified collection counts match backup exactly`);

        // 5. Drop the temporary database
        await restoredConn.db.dropDatabase();
        console.log(`[PASS] Temporary database "${targetDbName}" dropped cleanly`);
      } finally {
        await restoredConn.close();
      }
    } catch (dbErr) {
      // If Atlas user is scoped to vhe_tbms (least-privilege rule), run in isolated test collections
      if (dbErr.message && dbErr.message.includes('not allowed to do action')) {
        console.log('[INFO] Atlas DB user role is least-privilege scoped to vhe_tbms. Verifying restore via isolated test collections...');
        usedPrefix = true;
        const prefix = 'TEST_restore_check';
        restoreResult = await runRestore(backupResult.filePath, 'vhe_tbms', {
          silent: true,
          autoConfirm: true,
          collectionPrefix: prefix,
        });

        if (!restoreResult.success) {
          throw new Error('Prefix restore failed.');
        }

        const liveDb = mongoose.connection.db;
        const restoredAdmins = await liveDb.collection(`${prefix}_admins`).countDocuments();
        const restoredBrokers = await liveDb.collection(`${prefix}_brokers`).countDocuments();
        const restoredVehicles = await liveDb.collection(`${prefix}_vehicles`).countDocuments();

        if (
          restoredAdmins !== backupResult.counts.admins ||
          restoredBrokers !== backupResult.counts.brokers ||
          restoredVehicles !== backupResult.counts.vehicles
        ) {
          throw new Error(
            `Count mismatch! Expected: ${JSON.stringify(backupResult.counts)}, Found: { admins: ${restoredAdmins}, brokers: ${restoredBrokers}, vehicles: ${restoredVehicles} }`
          );
        }
        console.log('[PASS] Restored collection counts match backup archive exactly');

        // Drop temporary test collections
        await liveDb.collection(`${prefix}_admins`).drop();
        await liveDb.collection(`${prefix}_brokers`).drop();
        await liveDb.collection(`${prefix}_vehicles`).drop();
        console.log('[PASS] Temporary test collections dropped cleanly');
      } else {
        throw dbErr;
      }
    }
  } finally {
    // 6. Cleanup test records from live DB
    if (testVehicle) await Vehicle.deleteOne({ _id: testVehicle._id });
    if (testBroker) await Broker.deleteOne({ _id: testBroker._id });
    if (testAdmin) await Admin.deleteOne({ _id: testAdmin._id });
    console.log('[PASS] Test records removed from live database');

    // 7. Cleanup test backup file
    if (backupResult && backupResult.filePath && fs.existsSync(backupResult.filePath)) {
      fs.unlinkSync(backupResult.filePath);
      console.log('[PASS] Temporary test backup archive cleaned up');
    }

    await mongoose.disconnect();
  }

  console.log('\n[OVERALL RESULT] Backup & Restore: PASS\n');
}

if (require.main === module) {
  verifyBackupRestore()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[FAIL] Backup/Restore Verification Failed:', err.message);
      process.exit(1);
    });
}

module.exports = { verifyBackupRestore };
