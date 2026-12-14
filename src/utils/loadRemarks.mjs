export const MAX_LOAD_REMARK_LENGTH = 1500;

export function validateLoadRemark(value) {
  if (typeof value !== 'string' || !value.trim()) return 'Enter a load update.';
  if (value.trim().length > MAX_LOAD_REMARK_LENGTH) return `Load updates must be ${MAX_LOAD_REMARK_LENGTH} characters or fewer.`;
  return '';
}

export function createLoadRemarkRequest(loadId, text) {
  return {
    endpoint: `/loads/${encodeURIComponent(loadId)}/remarks`,
    options: { method: 'POST', body: JSON.stringify({ text: text.trim() }) },
  };
}

export function newestFirstRemarks(remarks) {
  return Array.isArray(remarks)
    ? [...remarks].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
    : [];
}
