export const BROKER_FORM_SECTIONS = [
  ['basic', 'Basic Details'], ['routes', 'Service Routes'],
  ['capabilities', 'Vehicle Capability'], ['notes', 'Notes'],
];

export function brokerErrorSection(key) {
  if (key === 'notes') return 'notes';
  if (key === 'vehicleCapabilities' || key === 'vehicleTypes') return 'capabilities';
  if (key === 'routes' || /^route-.*-(from|to)$/.test(key)) return 'routes';
  if (key.startsWith('route-')) return 'capabilities';
  return 'basic';
}

export function firstInvalidBrokerSection(errors = {}) {
  const sections = new Set(Object.keys(errors).filter((key) => errors[key]).map(brokerErrorSection));
  return BROKER_FORM_SECTIONS.find(([id]) => sections.has(id))?.[0];
}
