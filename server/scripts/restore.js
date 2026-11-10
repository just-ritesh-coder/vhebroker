/**
 * Database Restore Script
 * Restores collections from a compressed gzip JSON backup file into a TARGET database.
 *
 * SAFETY RULES:
 * 1. Target database name MUST be provided explicitly as a command argument.
 * 2. Never targets the live database by default.
 * 3. Requires explicit confirmation prompt unless --confirm flag is passed.
 *
 * Usage:
 *   node scripts/restore.js <path-to-backup.json.gz> <target_database_name> [--confirm]
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const readline = require('readline');
const mongoose = require('mongoose');

// Load environment variables
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function askConfirmation(query) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase());
    });
  });
}

function buildTargetUri(baseUri, targetDbName) {
  const parsed = new URL(baseUri.replace(/^mongodb\+srv:\/\//, 'http://').replace(/^mongodb:\/\//, 'http://'));
  const isSrv = baseUri.startsWith('mongodb+srv://');
  const protocol = isSrv ? 'mongodb+srv://' : 'mongodb://';

  const auth = parsed.username ? `${parsed.username}:${parsed.password}@` : '';
  const host = parsed.host;
  const searchParams = parsed.search ? parsed.search : '';

  return `${protocol}${auth}${host}/${targetDbName}${searchParams}`;
}

async function runRestore(backupFilePath, targetDbName, options = {}) {
  const silent = options.silent || false;
  const autoConfirm = options.autoConfirm || false;
  const collectionPrefix = options.collectionPrefix || '';
  const baseUri = options.baseUri || process.env.MONGODB_URI;

  if (!baseUri) {
    throw new Error('MONGODB_URI is not set in environment or options.');
  }

  if (!backupFilePath) {
    throw new Error('Backup file path must be specified.');
  }

  if (!targetDbName || typeof targetDbName !== 'string' || targetDbName.trim() === '') {
    throw new Error('TARGET database name must be explicitly specified. Live database is never targeted by default.');
  }

  const resolvedFilePath = path.isAbsolute(backupFilePath)
    ? backupFilePath
    : path.join(process.cwd(), backupFilePath);

  if (!fs.existsSync(resolvedFilePath)) {
    throw new Error(`Backup file does not exist: ${resolvedFilePath}`);
  }

  // Read and decompress
  const compressedBuffer = fs.readFileSync(resolvedFilePath);
  const jsonString = zlib.gunzipSync(compressedBuffer).toString('utf-8');
  const backupData = JSON.parse(jsonString);

  if (!backupData.collections || !backupData.collections.admins || !backupData.collections.brokers || !backupData.collections.vehicles) {
    throw new Error('Invalid backup file format: missing required collection structures.');
  }

  if (!silent) {
    console.log(`[Restore] Backup timestamp: ${backupData.timestamp}`);
    console.log(`[Restore] Source database: ${backupData.database}`);
    console.log(`[Restore] Target database: ${targetDbName}`);
    if (collectionPrefix) console.log(`[Restore] Collection prefix: ${collectionPrefix}`);
    console.log(`[Restore] Records to restore: ${backupData.counts.admins} admins, ${backupData.counts.brokers} brokers, ${backupData.counts.vehicles} vehicles.`);
  }

  // Safety confirmation
  if (!autoConfirm) {
    const confirmation = await askConfirmation(
      `\n⚠️  WARNING: You are about to restore data into database "${targetDbName}".\nAre you sure you want to proceed? Type "yes" to confirm: `
    );
    if (confirmation !== 'yes') {
      console.log('[Restore] Restore cancelled by user.');
      return { success: false, cancelled: true };
    }
  }

  const targetUri = buildTargetUri(baseUri, targetDbName);
  const conn = await mongoose.createConnection(targetUri).asPromise();

  try {
    const db = conn.db;

    const adminsCollName = collectionPrefix ? `${collectionPrefix}_admins` : 'admins';
    const brokersCollName = collectionPrefix ? `${collectionPrefix}_brokers` : 'brokers';
    const vehiclesCollName = collectionPrefix ? `${collectionPrefix}_vehicles` : 'vehicles';

    // Restore admins collection
    const adminsColl = db.collection(adminsCollName);
    await adminsColl.deleteMany({});
    if (backupData.collections.admins.length > 0) {
      await adminsColl.insertMany(backupData.collections.admins);
    }

    // Restore brokers collection
    const brokersColl = db.collection(brokersCollName);
    await brokersColl.deleteMany({});
    if (backupData.collections.brokers.length > 0) {
      await brokersColl.insertMany(backupData.collections.brokers);
    }

    // Restore vehicles collection
    const vehiclesColl = db.collection(vehiclesCollName);
    await vehiclesColl.deleteMany({});
    if (backupData.collections.vehicles.length > 0) {
      await vehiclesColl.insertMany(backupData.collections.vehicles);
    }

    const restoredCounts = {
      admins: await adminsColl.countDocuments(),
      brokers: await brokersColl.countDocuments(),
      vehicles: await vehiclesColl.countDocuments(),
    };

    if (!silent) {
      console.log(`[Restore] Successfully restored into "${targetDbName}":`);
      console.log(`  - Admins (${adminsCollName}): ${restoredCounts.admins}`);
      console.log(`  - Brokers (${brokersCollName}): ${restoredCounts.brokers}`);
      console.log(`  - Vehicles (${vehiclesCollName}): ${restoredCounts.vehicles}`);
    }

    return {
      success: true,
      targetDb: targetDbName,
      restoredCounts,
    };
  } finally {
    await conn.close();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const backupFile = args[0];
  const targetDb = args[1];
  const autoConfirm = args.includes('--confirm');

  if (!backupFile || !targetDb) {
    console.error('Usage: node scripts/restore.js <path-to-backup.json.gz> <target_database_name> [--confirm]');
    process.exit(1);
  }

  runRestore(backupFile, targetDb, { autoConfirm })
    .then((result) => {
      if (result.success) {
        console.log('[Restore] Process completed successfully.');
        process.exit(0);
      } else {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error('[Restore Error]', err.message);
      process.exit(1);
    });
}

module.exports = { runRestore };
