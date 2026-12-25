const SECTION_REGISTRY = Object.freeze([
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'broker_management', label: 'Broker Management' },
  { key: 'route_enquiry', label: 'Route Enquiry' },
  { key: 'party_management', label: 'Party Management' },
  { key: 'lr_management', label: 'LR / Load Management' },
  { key: 'quotations', label: 'Quotations' },
]);

const SECTION_KEYS = new Set(SECTION_REGISTRY.map(({ key }) => key));

function normalizeSectionPermissions(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((key) => typeof key === 'string' && SECTION_KEYS.has(key)))];
}

function invalidSectionPermissions(value) {
  if (!Array.isArray(value)) return ['sectionPermissions must be an array'];
  return [...new Set(value.filter((key) => typeof key !== 'string' || !SECTION_KEYS.has(key)))];
}

function requireSectionAccess(sectionKey) {
  if (!SECTION_KEYS.has(sectionKey)) throw new Error(`Unknown section permission: ${sectionKey}`);
  return (req, res, next) => {
    if (req.admin) return next();
    // Section assignments control employee write access. Employees retain read-only
    // access to registered business sections so existing workflows remain visible.
    if (req.employee && ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const permissions = normalizeSectionPermissions(req.employee?.sectionPermissions);
    if (req.employee && permissions.includes(sectionKey)) return next();
    return res.status(403).json({
      success: false,
      error: { message: `Access to ${SECTION_REGISTRY.find((item) => item.key === sectionKey)?.label || 'this section'} is not assigned.`, statusCode: 403 },
    });
  };
}

module.exports = { SECTION_REGISTRY, SECTION_KEYS, normalizeSectionPermissions, invalidSectionPermissions, requireSectionAccess };
