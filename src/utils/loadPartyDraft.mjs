export function createEmptyPartyDraft() {
  return { companyName: '', contactPerson: '', email: '', mobile: '', gstin: '', city: '', address: '' };
}

export function createEmptyLoadPartyDrafts() {
  return { consignor: createEmptyPartyDraft(), consignee: createEmptyPartyDraft() };
}

export function updateLoadPartyDraft(drafts, role, field, value) {
  if (!['consignor', 'consignee'].includes(role)) throw new Error('Unknown Load Party role');
  return { ...drafts, [role]: { ...drafts[role], [field]: value } };
}

export function createEmptyLoadPartyDuplicateChecks() {
  const empty = () => ({ status: 'idle', result: null, error: '' });
  return { consignor: empty(), consignee: empty() };
}

export function updateLoadPartyDuplicateCheck(checks, role, nextState) {
  if (!['consignor', 'consignee'].includes(role)) throw new Error('Unknown Load Party role');
  return { ...checks, [role]: { ...checks[role], ...nextState } };
}

export function isPartyDuplicateIdentityField(field) {
  return ['companyName', 'mobile', 'gstin'].includes(field);
}

export function invalidateLoadPartyDuplicateCheck(checks, role) {
  return updateLoadPartyDuplicateCheck(checks, role, { status: 'idle', result: null, error: '' });
}

export function selectedLoadPartyCandidate(candidate) {
  if (!candidate?.id) return null;
  const name = candidate.companyName || '';
  return { party: String(candidate.id), name, display: name, item: candidate };
}

export function validateNewPartyDraft(draft = {}) {
  const errors = {};
  const companyName = typeof draft.companyName === 'string' ? draft.companyName.trim() : '';
  const email = typeof draft.email === 'string' ? draft.email.trim() : '';
  if (!companyName) errors.companyName = 'Company name is required';
  if (!email) errors.email = 'Email is required';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address';
  return errors;
}
