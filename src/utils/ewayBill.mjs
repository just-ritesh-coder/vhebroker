const INDIA = 'Asia/Kolkata';
const WARNING_MS = 48 * 60 * 60 * 1000;
import { ewayBillsFromLoad } from './ewayBills.mjs';

function parseExpiry(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    const calendar = new Date(Date.UTC(year, month - 1, day));
    if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null;
    const dateOnly = new Date(`${value}T23:59:59.999+05:30`);
    return Number.isNaN(dateOnly.getTime()) ? null : dateOnly;
  }
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function indiaDayBounds(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const start = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00+05:30`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function getEwayBillState(number, expiresAt, now = new Date()) {
  if (!String(number || '').trim()) return { state: 'not_added', label: 'Not Added', tone: 'neutral' };
  const expiry = parseExpiry(expiresAt);
  if (!expiry) return { state: 'unknown', label: 'Expiry Not Set', tone: 'neutral' };
  const { start, end } = indiaDayBounds(now);
  if (expiry < now) return { state: 'expired', label: 'Expired', tone: 'danger' };
  if (expiry >= start && expiry < end) return { state: 'expiresToday', label: 'Expires Today', tone: 'warning' };
  if (expiry.getTime() <= now.getTime() + WARNING_MS) return { state: 'expiringSoon', label: 'Expiring Soon', tone: 'warning' };
  return { state: 'valid', label: 'Valid', tone: 'success' };
}

export function getLoadEwayBillState(load, now = new Date()) {
  const bills = ewayBillsFromLoad(load).filter((bill) => String(bill.number || '').trim());
  if (!bills.length) return getEwayBillState('', null, now);
  const priority = ['expired', 'expiresToday', 'expiringSoon', 'unknown', 'valid'];
  const states = bills.map((bill) => getEwayBillState(bill.number, bill.expiryDate, now));
  return priority.map((state) => states.find((item) => item.state === state)).find(Boolean) || states[0];
}

export function formatIndiaDate(value, options = { dateStyle: 'medium' }) {
  if (!value || Number.isNaN(new Date(value).getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: INDIA }).format(new Date(value));
}
