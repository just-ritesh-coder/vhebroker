export const MAX_LOAD_REMARK_LENGTH = 1500;

export function createLoadRemarkRequestId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 18)}`;
}

export function validateLoadRemark(value) {
  if (typeof value !== 'string' || !value.trim()) return 'Enter a load update.';
  if (value.trim().length > MAX_LOAD_REMARK_LENGTH) return `Load updates must be ${MAX_LOAD_REMARK_LENGTH} characters or fewer.`;
  return '';
}

export function createLoadRemarkRequest(loadId, text, requestId = createLoadRemarkRequestId()) {
  return {
    endpoint: `/loads/${encodeURIComponent(loadId)}/remarks`,
    options: { method: 'POST', body: JSON.stringify({ text: text.trim(), requestId }) },
  };
}

export function newestFirstRemarks(remarks) {
  if (!Array.isArray(remarks)) return [];
  return remarks.map((remark, index) => ({ remark, index, time: Date.parse(remark?.createdAt || '') }))
    .sort((left, right) => {
      const leftValid = Number.isFinite(left.time); const rightValid = Number.isFinite(right.time);
      if (leftValid && rightValid) return right.time - left.time || right.index - left.index;
      if (leftValid !== rightValid) return leftValid ? -1 : 1;
      return right.index - left.index;
    }).map(({ remark }) => remark);
}

export function latestLoadRemark(remarks) {
  return newestFirstRemarks(remarks)[0] || null;
}
