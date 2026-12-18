const EMPTY_DATE = '\u2014';

export function formatAutomationDate(value) {
  if (!value) return EMPTY_DATE;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return EMPTY_DATE;

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
