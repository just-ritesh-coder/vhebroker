/**
 * Broker Request Validators
 * Pure JS checks - no external dependencies
 */

const vehicleCapabilityTypes = require('../vehicleCapabilityTypes.json');

const ALLOWED_FIELDS = [
  'name',
  'companyName',
  'company_name',
  'contactPerson',
  'contact_person',
  'mobile',
  'alternateMobile',
  'alt_mobile',
  'gstin',
  'gst_number',
  'address',
  'city',
  'state',
  'vehicleTypes',
  'vehicleCapabilities',
  'routes',
  'status',
  'notes',
];

const MOBILE_REGEX = /^[6-9]\d{9}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

function normalizeCityName(str) {
  if (!str) return '';
  return str
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Validates and normalizes broker payload for create and update
 * @param {Object} body
 * @param {boolean} isUpdate - true if PUT request (partial or full)
 */
function validateBrokerInput(body, isUpdate = false) {
  const errors = {};

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      isValid: false,
      errors: { body: 'Request body must be a valid JSON object' },
      sanitized: null,
    };
  }

  // 1. Unknown fields check
  const incomingKeys = Object.keys(body);
  const unknownKeys = incomingKeys.filter((key) => !ALLOWED_FIELDS.includes(key));
  if (unknownKeys.length > 0) {
    return {
      isValid: false,
      errors: {
        unknownFields: `Unrecognized fields: ${unknownKeys.join(', ')}. Not allowed.`,
      },
      sanitized: null,
    };
  }

  const sanitized = {};

  // Company Name
  const rawCompanyName = body.companyName !== undefined ? body.companyName : body.company_name;
  if (!isUpdate || rawCompanyName !== undefined) {
    if (!rawCompanyName || typeof rawCompanyName !== 'string' || !rawCompanyName.trim()) {
      errors.companyName = 'Company name is required';
    } else if (rawCompanyName.trim().length < 2) {
      errors.companyName = 'Company name must be at least 2 characters';
    } else {
      sanitized.companyName = rawCompanyName.trim();
    }
  }

  // Contact Person
  const rawContact = body.contactPerson !== undefined ? body.contactPerson : body.contact_person;
  if (rawContact !== undefined) {
    sanitized.contactPerson = typeof rawContact === 'string' ? rawContact.trim() : '';
  }

  // Name (Internal broker name, fallback to contact person or company name)
  const rawName = body.name;
  if (rawName !== undefined && typeof rawName === 'string' && rawName.trim()) {
    sanitized.name = rawName.trim();
  } else if (sanitized.contactPerson) {
    sanitized.name = sanitized.contactPerson;
  } else if (sanitized.companyName) {
    sanitized.name = sanitized.companyName;
  }

  // Mobile
  const rawMobile = body.mobile;
  if (!isUpdate || rawMobile !== undefined) {
    const mobileStr = rawMobile !== undefined && rawMobile !== null ? String(rawMobile).trim() : '';
    if (!mobileStr) {
      errors.mobile = 'Mobile number is required';
    } else if (!MOBILE_REGEX.test(mobileStr)) {
      errors.mobile = 'Please enter a valid 10-digit Indian mobile number starting with 6-9';
    } else {
      sanitized.mobile = mobileStr;
    }
  }

  // Alternate Mobile
  const rawAltMobile = body.alternateMobile !== undefined ? body.alternateMobile : body.alt_mobile;
  if (rawAltMobile !== undefined) {
    if (rawAltMobile === null || rawAltMobile === '') {
      sanitized.alternateMobile = null;
    } else {
      const altStr = String(rawAltMobile).trim();
      if (!altStr) {
        sanitized.alternateMobile = null;
      } else if (!MOBILE_REGEX.test(altStr)) {
        errors.alternateMobile = 'Please enter a valid 10-digit Indian alternate mobile number';
      } else {
        sanitized.alternateMobile = altStr;
      }
    }
  }

  // GSTIN
  const rawGstin = body.gstin !== undefined ? body.gstin : body.gst_number;
  if (rawGstin !== undefined) {
    if (rawGstin === null || rawGstin === '') {
      if (isUpdate) sanitized.gstin = undefined;
    } else {
      const gstinStr = String(rawGstin).trim().toUpperCase();
      if (!gstinStr) {
        if (isUpdate) sanitized.gstin = undefined;
      } else if (!GSTIN_REGEX.test(gstinStr)) {
        errors.gstin = 'Please enter a valid 15-character GSTIN format (e.g. 07AABCS1429B1ZB)';
      } else {
        sanitized.gstin = gstinStr;
      }
    }
  }

  // Address, City, State, Notes
  if (body.address !== undefined) sanitized.address = String(body.address || '').trim();
  if (body.city !== undefined) sanitized.city = String(body.city || '').trim();
  if (body.state !== undefined) sanitized.state = String(body.state || '').trim();
  if (body.notes !== undefined) sanitized.notes = String(body.notes || '').trim();

  // Status
  if (body.status !== undefined) {
    const statusStr = String(body.status).toLowerCase().trim();
    if (!['active', 'inactive'].includes(statusStr)) {
      errors.status = "Status must be either 'active' or 'inactive'";
    } else {
      sanitized.status = statusStr;
    }
  }

  // Vehicle Types
  if (body.vehicleTypes !== undefined) {
    if (!Array.isArray(body.vehicleTypes)) {
      errors.vehicleTypes = 'Vehicle types must be an array of strings';
    } else {
      sanitized.vehicleTypes = body.vehicleTypes.map((v) => String(v).trim()).filter(Boolean);
    }
  }

  if (body.vehicleCapabilities !== undefined) {
    if (!Array.isArray(body.vehicleCapabilities)) {
      errors.vehicleCapabilities = 'Vehicle capabilities must be an array';
    } else {
      const capabilities = [];
      const seen = new Set();
      for (const [index, entry] of body.vehicleCapabilities.entries()) {
        const vehicleType = typeof entry?.vehicleType === 'string' ? entry.vehicleType.trim() : '';
        const capacityTons = entry?.capacityTons;
        if (!vehicleCapabilityTypes.includes(vehicleType)) {
          errors.vehicleCapabilities = `Entry ${index + 1} requires a supported vehicle type`;
          break;
        }
        if (!Number.isFinite(capacityTons) || capacityTons <= 0) {
          errors.vehicleCapabilities = `Entry ${index + 1} requires a positive capacity in MT`;
          break;
        }
        const key = `${vehicleType}:${capacityTons}`;
        if (seen.has(key)) {
          errors.vehicleCapabilities = `Entry ${index + 1} duplicates a vehicle type and capacity`;
          break;
        }
        seen.add(key);
        capabilities.push({ vehicleType, capacityTons });
      }
      if (!errors.vehicleCapabilities) sanitized.vehicleCapabilities = capabilities;
    }
  }

  // Routes
  if (body.routes !== undefined) {
    if (!Array.isArray(body.routes)) {
      errors.routes = 'Routes must be an array of { from, to } objects';
    } else {
      const validRoutes = [];
      const seenRoutes = new Set();
      for (let i = 0; i < body.routes.length; i++) {
        const r = body.routes[i];
        if (!r || typeof r !== 'object') {
          errors.routes = `Route at index ${i} must be an object with 'from' and 'to'`;
          break;
        }

        const rawFrom = r.from !== undefined && r.from !== null ? String(r.from).trim() : '';
        const rawTo = r.to !== undefined && r.to !== null ? String(r.to).trim() : '';

        if (!rawFrom || !rawTo) {
          errors.routes = `Route at index ${i} must have non-empty 'from' and 'to'`;
          break;
        }

        if (rawFrom.toLowerCase() === rawTo.toLowerCase()) {
          errors.routes = `Route at index ${i} origin and destination cannot be the same`;
          break;
        }

        const from = normalizeCityName(rawFrom);
        const to = normalizeCityName(rawTo);
        const routeKey = `${from.toLowerCase()}→${to.toLowerCase()}`;

        if (!seenRoutes.has(routeKey)) {
          seenRoutes.add(routeKey);
          validRoutes.push({ from, to });
        }
      }
      if (!errors.routes) {
        sanitized.routes = validRoutes;
      }
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    sanitized: Object.keys(errors).length === 0 ? sanitized : null,
  };
}

module.exports = {
  validateBrokerInput,
  MOBILE_REGEX,
  GSTIN_REGEX,
};

