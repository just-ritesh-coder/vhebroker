export const MAX_LOAD_PARTIES = 15;

export function emptyLoadParty() {
  return { party: '', name: '', contactNumber: '' };
}

function referenceId(value) {
  if (!value) return '';
  return String(typeof value === 'object' ? value._id || value.id || '' : value);
}

function normalizeEntry(entry) {
  return {
    party: referenceId(entry?.party),
    name: typeof entry?.name === 'string' ? entry.name : '',
    contactNumber: typeof entry?.contactNumber === 'string' ? entry.contactNumber : '',
  };
}

export function loadPartiesFromRecord(load, role, { keepEmpty = false } = {}) {
  if (!['consignor', 'consignee'].includes(role)) throw new Error('Unknown Load Party role');
  const plural = `${role}s`;
  const stored = Array.isArray(load?.[plural]) && load[plural].length
    ? load[plural].map(normalizeEntry)
    : load?.[role] ? [normalizeEntry(load[role])] : [];
  const parties = stored.filter((entry) => entry.party || entry.name.trim() || entry.contactNumber.trim());
  return parties.length || !keepEmpty ? parties : [emptyLoadParty()];
}

export function cleanLoadParties(parties) {
  if (!Array.isArray(parties)) return [];
  return parties.map(normalizeEntry).map(({ party, name, contactNumber }) => ({ party: party || null, name: name.trim(), contactNumber: contactNumber.trim() }))
    .filter((entry) => entry.party || entry.name || entry.contactNumber);
}

export function duplicateLoadPartyIndexes(parties) {
  const firstIndexByParty = new Map();
  const duplicates = new Set();
  if (!Array.isArray(parties)) return [];
  for (const [index, entry] of parties.entries()) {
    const reference = referenceId(entry?.party).trim().toLowerCase();
    if (!reference) continue;
    if (firstIndexByParty.has(reference)) {
      duplicates.add(firstIndexByParty.get(reference));
      duplicates.add(index);
    } else firstIndexByParty.set(reference, index);
  }
  return [...duplicates];
}
