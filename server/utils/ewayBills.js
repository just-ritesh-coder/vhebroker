const MAX_EWAY_BILLS = 10;

function normalizeEwayNumber(value) {
  return value.normalize('NFKC').replace(/\s+/g, '').toLocaleUpperCase('en');
}

function parseEwayExpiry(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    const calendar = new Date(Date.UTC(year, month - 1, day));
    if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null;
    const date = new Date(`${value}T23:59:59.999+05:30`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? new Date(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function legacyEwayBills(load) {
  if (Array.isArray(load?.ewayBills)) return load.ewayBills;
  if (String(load?.ewayBillNumber || '').trim() || load?.ewayBillExpiresAt) return [{ number: load.ewayBillNumber || '', expiryDate: load.ewayBillExpiresAt || null }];
  return [];
}

function normalizeEwayBills(value) {
  if (!Array.isArray(value)) return { error: 'must be an array' };
  if (value.length > MAX_EWAY_BILLS) return { error: `must contain ${MAX_EWAY_BILLS} or fewer E-Way Bills` };
  const numbers = new Set();
  const bills = [];
  for (const [index, item] of value.entries()) {
    const field = `E-Way Bill ${index + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { error: `${field} must be an object` };
    if (Object.keys(item).some((key) => !['number', 'expiryDate'].includes(key))) return { error: `${field} contains unsupported fields` };
    if (typeof item.number !== 'string') return { error: `${field} number must be text` };
    const number = item.number.trim();
    const hasExpiry = item.expiryDate !== undefined && item.expiryDate !== null && item.expiryDate !== '';
    if (!number && !hasExpiry) continue;
    if (!number) return { error: `${field} number is required` };
    if (!hasExpiry) return { error: `${field} expiry date is required` };
    if (typeof item.expiryDate !== 'string' && !(item.expiryDate instanceof Date)) return { error: `${field} expiry date must be text` };
    const expiryDate = parseEwayExpiry(item.expiryDate);
    if (!expiryDate) return { error: `${field} expiry date must be valid` };
    const key = normalizeEwayNumber(number);
    if (numbers.has(key)) return { error: 'E-Way Bill numbers must be unique within a Load' };
    numbers.add(key);
    bills.push({ number, expiryDate });
  }
  return { value: bills };
}

module.exports = { MAX_EWAY_BILLS, normalizeEwayNumber, parseEwayExpiry, normalizeEwayBills, legacyEwayBills };
