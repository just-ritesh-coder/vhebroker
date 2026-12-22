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
  return Array.isArray(remarks)
    ? [...remarks].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
    : [];
}

export function latestLoadRemark(remarks) {
  return newestFirstRemarks(remarks)[0] || null;
}
