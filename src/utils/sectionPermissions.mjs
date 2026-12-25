export const SECTION_REGISTRY = Object.freeze([
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'broker_management', label: 'Broker Management' },
  { key: 'route_enquiry', label: 'Route Enquiry' },
  { key: 'party_management', label: 'Party Management' },
  { key: 'lr_management', label: 'LR / Load Management' },
  { key: 'quotations', label: 'Quotations' },
]);
export const SECTION_KEYS = new Set(SECTION_REGISTRY.map(({ key }) => key));
export const normalizeSectionPermissions = (value) => Array.isArray(value)
  ? [...new Set(value.filter((key) => typeof key === 'string' && SECTION_KEYS.has(key)))]
  : [];
