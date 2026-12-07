export const EMPTY_ENQUIRY_DRAFT = {
  from_city: '',
  to_city: '',
  required_quantity: '',
  weight: '',
  vehicle_type: '',
  material_type: '',
  remark: '',
};

export function validateRouteEnquiry({ from_city, to_city, required_quantity, weight }) {
  const errors = {};
  if (!from_city.trim()) errors.from_city = 'Enter an origin city.';
  if (!to_city.trim()) errors.to_city = 'Enter a destination city.';
  if (required_quantity !== '' && (!Number.isSafeInteger(Number(required_quantity)) || Number(required_quantity) <= 0)) {
    errors.required_quantity = 'Enter a positive whole number.';
  }
  if (weight !== '' && (!Number.isFinite(Number(weight)) || Number(weight) <= 0)) {
    errors.weight = 'Enter a capacity greater than zero.';
  }
  return errors;
}

export function getWhatsAppEnquiryUrl(mobile, remark) {
  if (!remark.trim()) throw new Error('Enter a remark before opening WhatsApp.');

  const compact = String(mobile ?? '').replace(/[\s().-]/g, '');
  // A saved Indian mobile can be local, use a trunk zero, or include country code 91.
  const match = /^(?:(?:\+|00)?91|0)?([6-9]\d{9})$/.exec(compact);
  if (!match) throw new Error('This broker does not have a valid Indian mobile number.');

  return `https://wa.me/91${match[1]}?text=${encodeURIComponent(remark)}`;
}
