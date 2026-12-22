export const MAX_EWAY_BILLS = 10;

export function ewayBillsFromLoad(load) {
  if (Array.isArray(load?.ewayBills) && load.ewayBills.length) return load.ewayBills.map((bill) => ({
    number: typeof bill?.number === 'string' ? bill.number : '',
    expiryDate: bill?.expiryDate || '',
  }));
  if (String(load?.ewayBillNumber || '').trim() || load?.ewayBillExpiresAt) return [{
    number: typeof load?.ewayBillNumber === 'string' ? load.ewayBillNumber : '',
    expiryDate: load?.ewayBillExpiresAt || '',
  }];
  return [];
}

export function cleanEwayBills(bills) {
  if (!Array.isArray(bills)) return [];
  return bills.filter((bill) => bill && (String(bill.number || '').trim() || bill.expiryDate))
    .map((bill) => ({ number: typeof bill.number === 'string' ? bill.number.trim() : '', expiryDate: bill.expiryDate || '' }));
}

export function validateEwayBills(bills) {
  if (!Array.isArray(bills)) return 'E-Way Bills must be a list.';
  if (bills.length > MAX_EWAY_BILLS) return `A Load can have up to ${MAX_EWAY_BILLS} E-Way Bills.`;
  const seen = new Set();
  for (const [index, bill] of bills.entries()) {
    if (!bill || typeof bill !== 'object' || Array.isArray(bill)) return `E-Way Bill ${index + 1} is invalid.`;
    if (typeof bill.number !== 'string') return `E-Way Bill ${index + 1} number must be text.`;
    const number = bill.number.trim();
    const expiry = bill.expiryDate || '';
    if (!number && !expiry) continue;
    if (!number) return `E-Way Bill ${index + 1} number is required.`;
    if (!expiry) return `E-Way Bill ${index + 1} expiry date is required.`;
    if (typeof expiry !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return `E-Way Bill ${index + 1} expiry date is invalid.`;
    const [year, month, day] = expiry.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return `E-Way Bill ${index + 1} expiry date is invalid.`;
    const key = number.normalize('NFKC').replace(/\s+/g, '').toLocaleUpperCase('en');
    if (seen.has(key)) return 'E-Way Bill numbers must be unique within a Load.';
    seen.add(key);
  }
  return '';
}

export function addEwayBill(bills) {
  const current = Array.isArray(bills) && bills.length ? bills : [{ number: '', expiryDate: '' }];
  return current.length >= MAX_EWAY_BILLS ? current : [...current, { number: '', expiryDate: '' }];
}

export function removeEwayBill(bills, index) {
  const current = Array.isArray(bills) ? bills : [];
  const remaining = current.filter((_, billIndex) => billIndex !== index);
  return remaining.length ? remaining : [{ number: '', expiryDate: '' }];
}
