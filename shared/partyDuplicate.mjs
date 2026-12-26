const INDIAN_MOBILE = /^[6-9]\d{9}$/;

export function normalizeGstin(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

export function normalizePartyMobile(value) {
  if (typeof value !== 'string') return '';
  const digits = value.trim().replace(/\D/g, '');
  if (!digits) return '';
  if (INDIAN_MOBILE.test(digits)) return digits;
  if (digits.length === 12 && digits.startsWith('91') && INDIAN_MOBILE.test(digits.slice(2))) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0') && INDIAN_MOBILE.test(digits.slice(1))) return digits.slice(1);
  // Retain country/trunk prefixes for other numbers; only punctuation is ignored.
  return digits;
}

function partyMobileValues(value, fallback) {
  const values = [
    ...(Array.isArray(value) ? value : (value == null ? [] : [value])),
    ...(fallback == null ? [] : [fallback]),
  ];
  return [...new Set(values.map(normalizePartyMobile).filter(Boolean))];
}

export function normalizePartyName(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

function candidateId(party) {
  const id = party?._id ?? party?.id;
  return id == null ? '' : String(id);
}

function sanitizeCandidate(party, matchTypes) {
  return {
    id: candidateId(party),
    companyName: typeof party.companyName === 'string' ? party.companyName : '',
    contactPerson: typeof party.contactPerson === 'string' ? party.contactPerson : '',
    mobile: typeof party.mobile === 'string' ? party.mobile : '',
    gstin: typeof party.gstin === 'string' ? party.gstin : '',
    city: typeof party.city === 'string' ? party.city : '',
    matchTypes,
  };
}

export function matchPartyDuplicates(draft = {}, parties = []) {
  const gstin = normalizeGstin(draft.gstin);
  const draftMobiles = partyMobileValues(draft.mobiles, draft.mobile);
  const name = normalizePartyName(draft.companyName);
  const usableParties = parties.filter((party) => candidateId(party));
  const gstinMatches = gstin ? usableParties.filter((party) => normalizeGstin(party.gstin) === gstin) : [];
  const mobileMatches = draftMobiles.length ? usableParties.filter((party) => {
    const partyMobiles = partyMobileValues(party.mobiles, party.mobile);
    return draftMobiles.some((mobile) => partyMobiles.includes(mobile));
  }) : [];
  const nameMatches = name ? usableParties.filter((party) => normalizePartyName(party.companyName) === name) : [];
  const gstinIds = new Set(gstinMatches.map(candidateId));
  const mobileIds = new Set(mobileMatches.map(candidateId));
  const hasBothStrongSignals = gstinIds.size > 0 && mobileIds.size > 0;
  const overlap = hasBothStrongSignals && [...gstinIds].some((id) => mobileIds.has(id));
  const ids = hasBothStrongSignals && !overlap
    ? [...gstinIds, ...[...mobileIds].filter((id) => !gstinIds.has(id))]
    : [...new Set([...gstinIds, ...mobileIds])];

  if (hasBothStrongSignals && !overlap) {
    const candidates = ids.map((id) => {
      const party = usableParties.find((item) => candidateId(item) === id);
      return sanitizeCandidate(party, [
        ...(gstinIds.has(id) ? ['exact_gstin'] : []),
        ...(mobileIds.has(id) ? ['exact_mobile'] : []),
      ]);
    });
    return { classification: 'conflict', reason: 'gstin_mobile_conflict', autoSelectable: false, candidates };
  }

  if (ids.length > 0) {
    const candidates = ids.map((id) => {
      const party = usableParties.find((item) => candidateId(item) === id);
      return sanitizeCandidate(party, [
        ...(gstinIds.has(id) ? ['exact_gstin'] : []),
        ...(mobileIds.has(id) ? ['exact_mobile'] : []),
      ]);
    });
    if (ids.length > 1) return { classification: 'ambiguous', reason: 'multiple_strong_matches', autoSelectable: false, candidates };
    return {
      classification: gstinIds.has(ids[0]) ? 'exact_gstin' : 'exact_mobile',
      reason: 'strong_identity_match', autoSelectable: true, candidates,
    };
  }

  if (nameMatches.length > 0) {
    const candidates = nameMatches.map((party) => sanitizeCandidate(party, ['possible_name']));
    if (candidates.length > 1) return { classification: 'ambiguous', reason: 'multiple_name_matches', autoSelectable: false, candidates };
    return { classification: 'possible_name', reason: 'normalized_name_match', autoSelectable: false, candidates };
  }

  return { classification: 'none', reason: 'no_match', autoSelectable: false, candidates: [] };
}
