const INDIA_TIME_ZONE = 'Asia/Kolkata';
const WARNING_MS = 48 * 60 * 60 * 1000;

function indiaDayBounds(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const start = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00+05:30`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

function ewayExpiryFilter(status, now = new Date()) {
  const { start, end } = indiaDayBounds(now);
  const number = { $exists: true, $nin: ['', null] };
  if (status === 'expired') return { ewayBillNumber: number, ewayBillExpiresAt: { $lt: now } };
  if (status === 'expiresToday') return { ewayBillNumber: number, ewayBillExpiresAt: { $gte: new Date(Math.max(now.getTime(), start.getTime())), $lt: end } };
  if (status === 'expiringSoon') return { ewayBillNumber: number, ewayBillExpiresAt: { $gte: end, $lte: new Date(now.getTime() + WARNING_MS) } };
  return null;
}

function activeEwayFilter(status, now = new Date()) {
  const expiryFilter = ewayExpiryFilter(status, now);
  return expiryFilter ? { status: { $ne: 'completed' }, ...expiryFilter } : null;
}

module.exports = { indiaDayBounds, ewayExpiryFilter, activeEwayFilter };
