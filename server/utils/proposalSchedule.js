const BUSINESS_TIMEZONE = 'Asia/Kolkata';
const TIMEZONE_OFFSET_MINUTES = 330;

function localParts(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).reduce((result, part) => {
    if (part.type !== 'literal') result[part.type] = Number(part.value);
    return result;
  }, {});
}

function localDateToUtc({ year, month, day, hour, minute }) {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - TIMEZONE_OFFSET_MINUTES * 60 * 1000);
}

function addLocalDays(parts, days) {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return { ...parts, year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function frequencyDays(frequency) {
  return { daily: 1, every2Days: 2, every3Days: 3, weekly: 7 }[frequency] || 7;
}

function nextSendAtForAutomation(now, automation = {}) {
  const current = localParts(now);
  const [hour, minute] = String(automation.sendTime || '10:00').split(':').map(Number);
  let target = { ...current, hour, minute };
  if (current.hour > hour || (current.hour === hour && current.minute >= minute)) {
    target = addLocalDays(target, frequencyDays(automation.frequency));
  }
  return localDateToUtc(target);
}

function occurrenceKey(value) {
  return new Date(value).toISOString();
}

module.exports = { BUSINESS_TIMEZONE, localParts, nextSendAtForAutomation, occurrenceKey };
