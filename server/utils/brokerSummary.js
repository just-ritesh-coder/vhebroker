const { Vehicle } = require('../models');

/**
 * Computes vehicle summary for one or more brokers.
 * Only ACTIVE vehicles (isActive: true) are counted.
 *
 * NOTE ON BUSINESS RULES:
 * - Archived brokers are completely excluded from lists and stats.
 * - Inactive brokers stay listed, but their available vehicles are treated
 *   as 0 in availability counts and route matching, and their fleet availability
 *   status is forced to "Unavailable".
 */
async function computeBrokersVehicleSummary(brokerIds, brokerStatusMap = {}) {
  if (!brokerIds || brokerIds.length === 0) return {};

  const vehicles = await Vehicle.find({
    broker: { $in: brokerIds },
    isActive: true,
  }).lean();

  const summaryMap = {};
  for (const id of brokerIds) {
    const idStr = String(id);
    summaryMap[idStr] = {
      types: [],
      minCapacity: null,
      maxCapacity: null,
      capacityRange: null,
      totalQuantity: 0,
      availableQuantity: 0,
      availabilityStatus: 'Unavailable',
      routes: [],
      recordCount: 0,
    };
  }

  for (const v of vehicles) {
    const bId = String(v.broker);
    if (!summaryMap[bId]) continue;

    const summary = summaryMap[bId];
    summary.recordCount++;

    if (v.vehicleType && !summary.types.includes(v.vehicleType)) {
      summary.types.push(v.vehicleType);
    }

    if (v.capacityTons !== undefined && v.capacityTons !== null) {
      if (summary.minCapacity === null || v.capacityTons < summary.minCapacity) {
        summary.minCapacity = v.capacityTons;
      }
      if (summary.maxCapacity === null || v.capacityTons > summary.maxCapacity) {
        summary.maxCapacity = v.capacityTons;
      }
    }

    summary.totalQuantity += Number(v.totalQuantity) || 0;
    summary.availableQuantity += Number(v.availableQuantity) || 0;

    if (Array.isArray(v.routes)) {
      for (const r of v.routes) {
        const routeStr = `${r.from} → ${r.to}`;
        if (!summary.routes.includes(routeStr)) {
          summary.routes.push(routeStr);
        }
      }
    }
  }

  // Finalize capacity ranges and availability statuses
  for (const bId of Object.keys(summaryMap)) {
    const summary = summaryMap[bId];
    const isBrokerActive = brokerStatusMap[bId] !== 'inactive';

    if (summary.minCapacity !== null && summary.maxCapacity !== null) {
      summary.capacityRange =
        summary.minCapacity === summary.maxCapacity
          ? `${summary.minCapacity}T`
          : `${summary.minCapacity}–${summary.maxCapacity}T`;
    }

    // Inactive broker fleet rule:
    // If broker is inactive, available fleet is 0 for matching and status is Unavailable
    if (!isBrokerActive) {
      summary.availableQuantity = 0;
      summary.availabilityStatus = 'Unavailable';
    } else if (summary.totalQuantity === 0 || summary.availableQuantity === 0) {
      summary.availabilityStatus = 'Unavailable';
    } else if (summary.availableQuantity < summary.totalQuantity) {
      summary.availabilityStatus = 'Partially Available';
    } else {
      summary.availabilityStatus = 'Available';
    }
  }

  return summaryMap;
}

/**
 * Format broker document with camelCase and snake_case aliases for frontend UI compatibility
 */
function formatBrokerResponse(brokerDoc, vehicleSummary = null) {
  const b = brokerDoc && brokerDoc.toObject ? brokerDoc.toObject() : { ...brokerDoc };
  if (!b) return null;

  return {
    ...b,
    id: b._id,
    // Frontend sampleData aliases
    company_name: b.companyName,
    contact_person: b.contactPerson,
    alt_mobile: b.alternateMobile,
    gst_number: b.gstin,
    created_at: b.createdAt,
    ...(vehicleSummary !== null ? { vehicleSummary } : {}),
  };
}

module.exports = {
  computeBrokersVehicleSummary,
  formatBrokerResponse,
};

