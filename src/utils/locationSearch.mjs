import { LOCATION_ALIASES } from '../data/locationAliases.mjs';

const normalized = (value) => String(value || '').normalize('NFKC').trim().toLocaleLowerCase('en-IN').replace(/\s+/g, ' ');
const indexedLocations = new WeakMap();

function indexLocations(locations) {
  if (Array.isArray(locations) && indexedLocations.has(locations)) return indexedLocations.get(locations);
  const unique = new Map();
  for (const location of locations || []) {
    if (!location?.city) continue;
    const cityKey = normalized(location.city);
    // Legacy aliases are retained in stored records/selectors but resolve to the
    // canonical suggestion when a user searches for the alias.
    if (LOCATION_ALIASES.has(cityKey)) continue;
    const key = `${cityKey}\u0000${normalized(location.state)}`;
    const prior = unique.get(key);
    unique.set(key, prior
      ? { ...prior, district: prior.district || location.district }
      : { ...location });
  }
  const index = [...unique.values()].map((location) => ({
    ...location,
    _city: normalized(location.city),
    _state: normalized(location.state),
    _district: normalized(location.district),
    _aliases: [...LOCATION_ALIASES].filter(([, canonical]) => normalized(canonical) === normalized(location.city)).map(([alias]) => alias),
  }));
  if (Array.isArray(locations)) indexedLocations.set(locations, index);
  return index;
}

export function searchIndianLocations(locations, query, minChars = 2, limit = 8) {
  const normalizedQuery = normalized(query);
  if (normalizedQuery.length < minChars) return [];
  const matched = [];
  for (const location of indexLocations(locations)) {
    const aliasExact = location._aliases.some((alias) => alias === normalizedQuery);
    const aliasStarts = location._aliases.some((alias) => alias.startsWith(normalizedQuery));
    const aliasContains = location._aliases.some((alias) => alias.includes(normalizedQuery));
    const score = location._city === normalizedQuery ? 7
      : aliasExact ? 6
        : location._city.startsWith(normalizedQuery) ? 5
          : aliasStarts ? 4
            : location._city.includes(normalizedQuery) || aliasContains ? 3
              : location._district.includes(normalizedQuery) ? 2
                : location._state.includes(normalizedQuery) ? 1 : 0;
    if (score) matched.push({ ...location, score, aliases: location._aliases });
  }
  return matched.sort((a, b) => b.score - a.score || Number(Boolean(b.preferred)) - Number(Boolean(a.preferred)) || a.city.localeCompare(b.city) || String(a.state).localeCompare(String(b.state))).slice(0, limit);
}

export function scheduleLocationSearch(value, delayMs, callback) {
  const timer = setTimeout(() => callback(value || ''), Math.max(0, delayMs));
  return () => clearTimeout(timer);
}
