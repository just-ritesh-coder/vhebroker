const { Vehicle, Broker } = require('../models');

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

  const [vehicles, brokers] = await Promise.all([
    Vehicle.find({
      broker: { $in: brokerIds },
      isActive: true,
    }).lean(),
    Broker.find({ _id: { $in: brokerIds } })
      .select('_id routes')
      .lean(),
  ]);

  const brokerRoutesMap = {};
  for (const b of brokers) {
    brokerRoutesMap[String(b._id)] = Array.isArray(b.routes) ? b.routes : [];
  }

  const summaryMap = {};
  for (const id of brokerIds) {
    const idStr = String(id);
    const bRoutes = brokerRoutesMap[idStr] || [];
    const initialRoutes = [];
    const fleetByRoute = {};

    for (const r of bRoutes) {
      const rKey = `${r.from} → ${r.to}`;
      initialRoutes.push(rKey);
      fleetByRoute[rKey] = [];
    }

    summaryMap[idStr] = {
      types: [],
      minCapacity: null,
      maxCapacity: null,
      capacityRange: null,
      totalQuantity: 0,
      availableQuantity: 0,
      availabilityStatus: 'Unavailable',
      routes: initialRoutes,
      fleetByRoute,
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

    const vAvail = Number(v.availableQuantity) || 0;
    const vTotal = Number(v.totalQuantity) || 0;
    summary.totalQuantity += vTotal;
    summary.availableQuantity += vAvail;

    const servesAll = v.servesAllRoutes !== false;
    if (servesAll) {
      const bRoutes = brokerRoutesMap[bId] || [];
      for (const r of bRoutes) {
        const rKey = `${r.from} → ${r.to}`;
        if (!summary.fleetByRoute[rKey]) summary.fleetByRoute[rKey] = [];
        summary.fleetByRoute[rKey].push({
          vehicleType: v.vehicleType,
          availableQuantity: vAvail,
          totalQuantity: vTotal,
          capacityTons: v.capacityTons,
        });
      }
    } else if (Array.isArray(v.routes)) {
      for (const r of v.routes) {
        const rKey = `${r.from} → ${r.to}`;
        if (!summary.routes.includes(rKey)) {
          summary.routes.push(rKey);
        }
        if (!summary.fleetByRoute[rKey]) summary.fleetByRoute[rKey] = [];
        summary.fleetByRoute[rKey].push({
          vehicleType: v.vehicleType,
          availableQuantity: vAvail,
          totalQuantity: vTotal,
          capacityTons: v.capacityTons,
        });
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

    if (!isBrokerActive) {
      summary.availableQuantity = 0;
      summary.availabilityStatus = 'Unavailable';
      for (const rKey of Object.keys(summary.fleetByRoute)) {
        summary.fleetByRoute[rKey].forEach((item) => {
          item.availableQuantity = 0;
        });
      }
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
    vehicleCapabilities: b.vehicleCapabilities ?? [],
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

