const mongoose = require('mongoose');

const ALLOWED_VEHICLE_FIELDS = [
  'broker',
  'broker_id',
  'vehicleType',
  'vehicle_type',
  'capacityTons',
  'weight_capacity',
  'totalQuantity',
  'availableQuantity',
  'available_quantity',
  'quantity',
  'routes',
  'from_location',
  'to_location',
  'availableDate',
  'available_date',
  'notes',
  'isActive',
  'status',
];

/**
 * Normalizes city names to Title Case for consistent route matching
 * e.g. "delhi" -> "Delhi", "new delhi" -> "New Delhi", "MUMBAI" -> "Mumbai"
 */
function normalizeCityName(cityName) {
  if (!cityName || typeof cityName !== 'string') return '';
  return cityName
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Validates and normalizes vehicle payload
 * @param {Object} body
 * @param {boolean} isUpdate
 */
function validateVehicleInput(body, isUpdate = false) {
  const errors = {};

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      isValid: false,
      errors: { body: 'Request body must be a valid JSON object' },
      sanitized: null,
    };
  }

  // 1. Check for unknown fields
  const incomingKeys = Object.keys(body);
  const unknownKeys = incomingKeys.filter((key) => !ALLOWED_VEHICLE_FIELDS.includes(key));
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

  // Broker Reference
  const rawBroker = body.broker !== undefined ? body.broker : body.broker_id;
  if (!isUpdate || rawBroker !== undefined) {
    if (!rawBroker) {
      errors.broker = 'Broker reference is required';
    } else if (!mongoose.Types.ObjectId.isValid(String(rawBroker))) {
      errors.broker = 'Invalid broker ID format';
    } else {
      sanitized.broker = String(rawBroker);
    }
  }

  // Vehicle Type
  const rawType = body.vehicleType !== undefined ? body.vehicleType : body.vehicle_type;
  if (!isUpdate || rawType !== undefined) {
    if (!rawType || typeof rawType !== 'string' || !rawType.trim()) {
      errors.vehicleType = 'Vehicle type is required';
    } else {
      sanitized.vehicleType = rawType.trim();
    }
  }

  // Capacity in Tons
  const rawCapacity = body.capacityTons !== undefined ? body.capacityTons : body.weight_capacity;
  if (!isUpdate || rawCapacity !== undefined) {
    const capNum = Number(rawCapacity);
    if (rawCapacity === undefined || rawCapacity === null || isNaN(capNum) || capNum <= 0) {
      errors.capacityTons = 'Capacity must be a number greater than 0';
    } else {
      sanitized.capacityTons = capNum;
    }
  }

  // Total Quantity
  const rawTotal = body.totalQuantity !== undefined ? body.totalQuantity : body.quantity;
  if (!isUpdate || rawTotal !== undefined) {
    const totalNum = Number(rawTotal);
    if (
      rawTotal === undefined ||
      rawTotal === null ||
      !Number.isInteger(totalNum) ||
      totalNum < 0
    ) {
      errors.totalQuantity = 'Total quantity must be an integer greater than or equal to 0';
    } else {
      sanitized.totalQuantity = totalNum;
    }
  }

  // Available Quantity (default = totalQuantity if create)
  const rawAvail = body.availableQuantity !== undefined ? body.availableQuantity : body.available_quantity;
  if (rawAvail !== undefined) {
    const availNum = Number(rawAvail);
    if (!Number.isInteger(availNum) || availNum < 0) {
      errors.availableQuantity = 'Available quantity must be an integer >= 0';
    } else {
      sanitized.availableQuantity = availNum;
    }
  } else if (!isUpdate && sanitized.totalQuantity !== undefined) {
    sanitized.availableQuantity = sanitized.totalQuantity;
  }

  // Cross-quantity check
  if (
    sanitized.totalQuantity !== undefined &&
    sanitized.availableQuantity !== undefined &&
    sanitized.availableQuantity > sanitized.totalQuantity
  ) {
    errors.availableQuantity = 'Available quantity cannot exceed total quantity';
  }

  // Routes
  if (body.routes !== undefined) {
    if (!Array.isArray(body.routes)) {
      errors.routes = 'Routes must be an array of { from, to } objects';
    } else {
      const parsedRoutes = [];
      for (let i = 0; i < body.routes.length; i++) {
        const r = body.routes[i];
        if (!r || typeof r !== 'object' || !r.from || !r.to) {
          errors.routes = `Route at index ${i} must have both 'from' and 'to'`;
          break;
        }
        parsedRoutes.push({
          from: normalizeCityName(r.from),
          to: normalizeCityName(r.to),
        });
      }
      if (!errors.routes) {
        sanitized.routes = parsedRoutes;
      }
    }
  } else if (body.from_location !== undefined || body.to_location !== undefined) {
    const from = normalizeCityName(body.from_location);
    const to = normalizeCityName(body.to_location);
    if (!from || !to) {
      errors.routes = 'Both from_location and to_location are required for route';
    } else {
      sanitized.routes = [{ from, to }];
    }
  }

  // Available Date
  const rawDate = body.availableDate !== undefined ? body.availableDate : body.available_date;
  if (rawDate !== undefined) {
    if (!rawDate) {
      sanitized.availableDate = null;
    } else if (rawDate instanceof Date) {
      if (isNaN(rawDate.getTime())) {
        errors.availableDate = 'Invalid date format';
      } else {
        sanitized.availableDate = rawDate;
      }
    } else {
      let parsed = new Date(rawDate);
      if (isNaN(parsed.getTime()) && typeof rawDate === 'string') {
        const dmy = rawDate.trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
        if (dmy) {
          const [, d, m, y] = dmy;
          parsed = new Date(`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
        }
      }
      if (isNaN(parsed.getTime())) {
        errors.availableDate = 'Invalid date format';
      } else {
        sanitized.availableDate = parsed;
      }
    }
  }

  // Notes
  if (body.notes !== undefined) {
    sanitized.notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  }

  // isActive / status
  if (body.isActive !== undefined) {
    sanitized.isActive = Boolean(body.isActive);
  } else if (body.status !== undefined) {
    const s = String(body.status).toLowerCase();
    sanitized.isActive = s === 'available' || s === 'active';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    sanitized: Object.keys(errors).length === 0 ? sanitized : null,
  };
}

module.exports = {
  validateVehicleInput,
  normalizeCityName,
};

