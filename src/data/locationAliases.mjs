// Search aliases only. Selecting a result explicitly chooses its canonical city;
// existing saved route text is never rewritten by this lookup table.
export const LOCATION_ALIASES = new Map([
  ['bangalore', 'Bengaluru'],
  ['bombay', 'Mumbai'],
  ['calcutta', 'Kolkata'],
]);
