/** Build a safe tel: URI from a stored Indian mobile or explicit international number. */
export function driverTelUri(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  if (!input || !/^\+?[\d\s().-]+$/.test(input)) return null;

  const compact = input.replace(/[\s().-]/g, '');
  const digits = compact.replace(/\D/g, '');
  if (compact.startsWith('+')) {
    if (digits.length < 8 || digits.length > 15) return null;
    if (digits.startsWith('91') && digits.length === 12 && !/[6-9]/.test(digits[2])) return null;
    return `tel:+${digits}`;
  }

  if (digits.length !== 10 || !/^[6-9]/.test(digits)) return null;
  return `tel:${digits}`;
}
