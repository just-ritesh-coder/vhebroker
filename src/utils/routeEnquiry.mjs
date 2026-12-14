export const EMPTY_ENQUIRY_DRAFT = {
  from_city: '',
  to_city: '',
  required_quantity: '',
  weight: '',
  weight_unit: 'MT',
  vehicle_type: '',
  custom_vehicle_type: '',
  material_type: '',
  remark: '',
};

export function buildRouteEnquirySearchParams(from, to, options = {}) {
  const params = new URLSearchParams({ from, to });
  if (options.vehicleType) params.set('vehicleType', options.vehicleType);
  if (options.minCapacity) params.set('minCapacity', options.minCapacity);
  if (options.capacityUnit) params.set('capacityUnit', options.capacityUnit);
  return params;
}

export function validateRouteEnquiry({ from_city, to_city, required_quantity, weight, weight_unit = 'MT', vehicle_type, custom_vehicle_type }) {
  const errors = {};
  if (!from_city.trim()) errors.from_city = 'Enter an origin city.';
  if (!to_city.trim()) errors.to_city = 'Enter a destination city.';
  if (required_quantity !== '' && (!Number.isSafeInteger(Number(required_quantity)) || Number(required_quantity) <= 0)) {
    errors.required_quantity = 'Enter a positive whole number.';
  }
  if (weight !== '' && (!Number.isFinite(Number(weight)) || Number(weight) <= 0)) {
    errors.weight = 'Enter a capacity greater than zero.';
  }
  if (weight !== '' && !['MT', 'KG', 'Ton'].includes(weight_unit)) errors.weight_unit = 'Select MT, KG, or Ton.';
  if (vehicle_type === 'Other' && !custom_vehicle_type?.trim()) errors.custom_vehicle_type = 'Enter the custom vehicle type.';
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
