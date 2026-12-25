const MAX_LOAD_PARTIES = 15;
const PARTY_FIELDS = new Set(['party', 'name', 'contactNumber']);

function normalizePartySnapshots(input) {
  if (!Array.isArray(input)) return { error: 'Parties must be an array' };
  if (input.length > MAX_LOAD_PARTIES) return { error: `A Load can have at most ${MAX_LOAD_PARTIES} parties of each type` };
  const value = [];
  const references = new Set();
  for (const [index, entry] of input.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || ![Object.prototype, null].includes(Object.getPrototypeOf(entry))) {
      return { error: `Party ${index + 1} must be an object` };
    }
    if (Object.keys(entry).some((key) => !PARTY_FIELDS.has(key))) return { error: `Party ${index + 1} contains an unsupported field` };
    if (entry.party !== undefined && entry.party !== null && entry.party !== '' && typeof entry.party !== 'string') return { error: `Party ${index + 1} reference must be text` };
    if (entry.name !== undefined && typeof entry.name !== 'string') return { error: `Party ${index + 1} name must be text` };
    if (entry.contactNumber !== undefined && typeof entry.contactNumber !== 'string') return { error: `Party ${index + 1} contact must be text` };
    const party = typeof entry.party === 'string' && entry.party.trim() ? entry.party.trim() : null;
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    const contactNumber = typeof entry.contactNumber === 'string' ? entry.contactNumber.trim() : '';
    if (name.length > 200) return { error: `Party ${index + 1} name must be 200 characters or fewer` };
    if (contactNumber.length > 50) return { error: `Party ${index + 1} contact must be 50 characters or fewer` };
    if (party) {
      const normalizedReference = party.toLowerCase();
      if (references.has(normalizedReference)) return { error: 'The same saved Party cannot be selected more than once' };
      references.add(normalizedReference);
    }
    if (party || name || contactNumber) value.push({ party, name, contactNumber });
  }
  return { value };
}

function loadPartySnapshots(load, pluralField, singularField) {
  const plural = load?.[pluralField];
  if (Array.isArray(plural) && plural.length) return plural.map((entry) => ({
    party: entry?.party || null,
    name: typeof entry?.name === 'string' ? entry.name : '',
    contactNumber: typeof entry?.contactNumber === 'string' ? entry.contactNumber : '',
  })).filter((entry) => entry.party || entry.name.trim() || entry.contactNumber.trim());
  const legacy = load?.[singularField];
  if (!legacy || typeof legacy !== 'object') return [];
  const entry = { party: legacy.party || null, name: typeof legacy.name === 'string' ? legacy.name : '', contactNumber: typeof legacy.contactNumber === 'string' ? legacy.contactNumber : '' };
  return entry.party || entry.name.trim() || entry.contactNumber.trim() ? [entry] : [];
}

function mirrorPartySnapshots(snapshots) {
  const first = snapshots[0];
  return first ? { ...first } : { party: null, name: '', contactNumber: '' };
}

module.exports = { MAX_LOAD_PARTIES, normalizePartySnapshots, loadPartySnapshots, mirrorPartySnapshots };
