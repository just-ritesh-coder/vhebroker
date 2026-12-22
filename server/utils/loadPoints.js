const MAX_LOAD_POINTS = 5;
const MAX_LOAD_POINT_LENGTH = 200;

function normalizeLoadPoints(value) {
  if (!Array.isArray(value)) return { error: 'must be an array' };
  if (value.length > MAX_LOAD_POINTS) return { error: `must contain ${MAX_LOAD_POINTS} or fewer points` };
  const seen = new Set();
  const points = [];
  for (const [index, item] of value.entries()) {
    if (typeof item !== 'string') return { error: `item ${index + 1} must be text` };
    const point = item.trim();
    if (point.length > MAX_LOAD_POINT_LENGTH) return { error: `item ${index + 1} must be ${MAX_LOAD_POINT_LENGTH} characters or fewer` };
    if (!point) continue;
    const key = point.normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('en');
    if (seen.has(key)) continue;
    seen.add(key);
    points.push(point);
  }
  return { value: points };
}

module.exports = { MAX_LOAD_POINTS, MAX_LOAD_POINT_LENGTH, normalizeLoadPoints };
