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
  let expiry;
  if (status === 'expired') expiry = { $lt: now };
  else if (status === 'expiresToday') expiry = { $gte: new Date(Math.max(now.getTime(), start.getTime())), $lt: end };
  else if (status === 'expiringSoon') expiry = { $gte: end, $lte: new Date(now.getTime() + WARNING_MS) };
  else return null;
  return { $or: [
    { ewayBillNumber: number, ewayBillExpiresAt: expiry },
    { ewayBills: { $elemMatch: { number, expiryDate: expiry } } },
  ] };
}

function activeEwayFilter(status, now = new Date()) {
  const expiryFilter = ewayExpiryFilter(status, now);
  return expiryFilter ? { status: { $ne: 'completed' }, ...expiryFilter } : null;
}

module.exports = { indiaDayBounds, ewayExpiryFilter, activeEwayFilter };
