export const MAX_LOAD_POINTS = 5;

export function addLoadPoint(points) {
  const current = Array.isArray(points) && points.length ? points : [''];
  return current.length >= MAX_LOAD_POINTS ? current : [...current, ''];
}

export function removeLoadPoint(points, index) {
  const current = Array.isArray(points) ? points : [];
  const remaining = current.filter((_, pointIndex) => pointIndex !== index);
  return remaining.length ? remaining : [''];
}

export function cleanLoadPoints(points) {
  if (!Array.isArray(points)) return [];
  const seen = new Set();
  const result = [];
  for (const value of points) {
    if (typeof value !== 'string') continue;
    const point = value.trim();
    if (!point) continue;
    const key = point.normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('en');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(point);
    if (result.length === MAX_LOAD_POINTS) break;
  }
  return result;
}

export function loadPointsFromRecord(load, pluralField, singularField) {
  const raw = Array.isArray(load?.[pluralField]) ? load[pluralField] : [load?.[singularField]];
  const points = cleanLoadPoints(raw);
  return points.length ? points : [''];
}

export function displayLoadPoints(load, pluralField, singularField) {
  return cleanLoadPoints(Array.isArray(load?.[pluralField]) ? load[pluralField] : [load?.[singularField]])
    .join(' → ');
}
