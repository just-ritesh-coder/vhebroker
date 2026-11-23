/**
 * Database Backup Script
 * Exports admins, brokers, and vehicles collections into a compressed gzip JSON file.
 * Retains the latest 14 backups in server/backups/ and purges older archives.
 *
 * NOTE: Contains sensitive admin password hashes. Backups are strictly gitignored
 * and must be stored securely.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const mongoose = require('mongoose');

// Load environment variables
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Admin, Broker, Vehicle } = require('../models');

const BACKUP_DIR = path.join(__dirname, '..', 'backups');
const MAX_BACKUPS = 14;

async function runBackup(options = {}) {
  const silent = options.silent || false;
  const uri = options.uri || process.env.MONGODB_URI;

  if (!uri) {
    throw new Error('MONGODB_URI is not set in environment or options.');
  }

  // Ensure backup directory exists
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  // Connect if not already connected
  let didConnectLocally = false;
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(uri);
    didConnectLocally = true;
  }

  try {
    const dbName = mongoose.connection.name;
    if (!silent) console.log(`[Backup] Exporting data from database: ${dbName}...`);

    const [admins, brokers, vehicles] = await Promise.all([
      Admin.find({}).select('+passwordHash').lean(),
      Broker.find({}).lean(),
      Vehicle.find({}).lean(),
    ]);

    const backupPayload = {
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      database: dbName,
      counts: {
        admins: admins.length,
        brokers: brokers.length,
        vehicles: vehicles.length,
      },
      collections: {
        admins,
        brokers,
        vehicles,
      },
    };

    const now = new Date();
    const timestampStr = now.toISOString().replace(/[:.]/g, '-');
    const fileName = `backup-${timestampStr}.json.gz`;
    const filePath = path.join(BACKUP_DIR, fileName);

    const jsonString = JSON.stringify(backupPayload, null, 2);
    const compressedBuffer = zlib.gzipSync(Buffer.from(jsonString, 'utf-8'));

    fs.writeFileSync(filePath, compressedBuffer);

    if (!silent) {
      console.log(`[Backup] Backup created successfully: ${fileName}`);
      console.log(`[Backup] Summary: ${admins.length} admins, ${brokers.length} brokers, ${vehicles.length} vehicles.`);
    }

    // ── Rotation: Keep latest MAX_BACKUPS ──
    const existingFiles = fs
      .readdirSync(BACKUP_DIR)
      .filter((file) => file.startsWith('backup-') && file.endsWith('.json.gz'))
      .map((file) => ({
        name: file,
        path: path.join(BACKUP_DIR, file),
        time: fs.statSync(path.join(BACKUP_DIR, file)).mtimeMs,
      }))
      .sort((a, b) => b.time - a.time);

    if (existingFiles.length > MAX_BACKUPS) {
      const filesToDelete = existingFiles.slice(MAX_BACKUPS);
      for (const f of filesToDelete) {
        fs.unlinkSync(f.path);
        if (!silent) console.log(`[Backup Rotation] Pruned old backup: ${f.name}`);
      }
    }

    return {
      success: true,
      fileName,
      filePath,
      counts: backupPayload.counts,
    };
  } finally {
    if (didConnectLocally) {
      await mongoose.disconnect();
    }
  }
}

if (require.main === module) {
  runBackup()
    .then(() => {
      console.log('[Backup] Process completed.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Backup Error]', err.message);
      process.exit(1);
    });
}

module.exports = { runBackup, BACKUP_DIR };

