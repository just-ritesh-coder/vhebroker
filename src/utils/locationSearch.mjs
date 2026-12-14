export function searchIndianLocations(locations, query, minChars = 2, limit = 8) {
  const normalizedQuery = String(query || '').trim().toLowerCase();
  if (normalizedQuery.length < minChars) return [];
  const matched = [];
  for (const location of locations || []) {
    const city = String(location?.city || '').toLowerCase();
    const state = String(location?.state || '').toLowerCase();
    const score = city.startsWith(normalizedQuery) ? 3
      : city.includes(normalizedQuery) ? 2
        : state.includes(normalizedQuery) ? 1 : 0;
    if (score) matched.push({ ...location, score });
  }
  return matched.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function scheduleLocationSearch(value, delayMs, callback) {
  const timer = setTimeout(() => callback(value || ''), Math.max(0, delayMs));
  return () => clearTimeout(timer);
}
