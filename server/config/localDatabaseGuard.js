const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const APPROVED_ATLAS_DATABASE = 'vhebroker_dev_118';
const APPROVED_ATLAS_HOSTS = new Set(['vhe.dppxrdc.mongodb.net']);

function parseDatabaseUri(value) {
  const raw = String(value || '').trim();
  if (!raw) return { ok: true, empty: true };
  let parsed;
  try { parsed = new URL(raw); } catch (_) { return { ok: false, reason: 'malformed URI' }; }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) return { ok: false, reason: 'unsupported URI scheme' };
  const hostname = String(parsed.hostname || '').toLowerCase();
  const database = decodeURIComponent(String(parsed.pathname || '').replace(/^\/+/, ''));
  if (!hostname || !database || database.includes('/')) return { ok: false, reason: 'missing host or database name' };
  return { ok: true, hostname, database };
}

function validateLocalDatabaseUri(value, { allowApprovedAtlas = false } = {}) {
  const parsed = parseDatabaseUri(value);
  if (parsed.empty) return null;
  if (!parsed.ok) return `MongoDB URI rejected during local development: ${parsed.reason}.`;
  if (LOCAL_HOSTS.has(parsed.hostname)) return null;
  if (allowApprovedAtlas && APPROVED_ATLAS_HOSTS.has(parsed.hostname) && parsed.database === APPROVED_ATLAS_DATABASE) return null;
  return 'MongoDB URI rejected during local development: host and database are not approved.';
}

module.exports = {
  APPROVED_ATLAS_DATABASE,
  APPROVED_ATLAS_HOSTS,
  LOCAL_HOSTS,
  parseDatabaseUri,
  validateLocalDatabaseUri,
};
