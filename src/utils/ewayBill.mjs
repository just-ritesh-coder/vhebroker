const INDIA = 'Asia/Kolkata';
const WARNING_MS = 48 * 60 * 60 * 1000;

export function indiaDayBounds(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const start = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00+05:30`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function getEwayBillState(number, expiresAt, now = new Date()) {
  if (!String(number || '').trim()) return { state: 'not_added', label: 'Not Added', tone: 'neutral' };
  if (!expiresAt || Number.isNaN(new Date(expiresAt).getTime())) return { state: 'unknown', label: 'Expiry Not Set', tone: 'neutral' };
  const expiry = new Date(expiresAt);
  const { end } = indiaDayBounds(now);
  if (expiry < now) return { state: 'expired', label: 'Expired', tone: 'danger' };
  if (expiry < end) return { state: 'expiresToday', label: 'Expires Today', tone: 'warning' };
  if (expiry.getTime() <= now.getTime() + WARNING_MS) return { state: 'expiringSoon', label: 'Expiring Soon', tone: 'warning' };
  return { state: 'valid', label: 'Valid', tone: 'success' };
}

export function formatIndiaDate(value, options = { dateStyle: 'medium' }) {
  if (!value || Number.isNaN(new Date(value).getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: INDIA }).format(new Date(value));
}
