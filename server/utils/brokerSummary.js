const { Broker } = require('../models');

/**
 * Computes capability summary for one or more brokers.
 * Legacy Vehicle inventory documents are intentionally ignored.
 */
async function computeBrokersVehicleSummary(brokerIds, brokerStatusMap = {}) {
  if (!brokerIds || brokerIds.length === 0) return {};

  const brokers = await Broker.find({ _id: { $in: brokerIds } })
      .select('_id routes vehicleCapabilities')
      .lean();

  const brokerRoutesMap = {};
  for (const b of brokers) {
    brokerRoutesMap[String(b._id)] = Array.isArray(b.routes) ? b.routes : [];
    b._capabilities = Array.isArray(b.vehicleCapabilities) ? b.vehicleCapabilities : [];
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
      routes: initialRoutes,
      fleetByRoute,
      recordCount: 0,
    };
  }

  for (const b of brokers) for (const v of b._capabilities) {
    v.broker = b._id;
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

    const servesAll = v.servesAllRoutes !== false;
    if (servesAll) {
      const bRoutes = brokerRoutesMap[bId] || [];
      for (const r of bRoutes) {
        const rKey = `${r.from} → ${r.to}`;
        if (!summary.fleetByRoute[rKey]) summary.fleetByRoute[rKey] = [];
        summary.fleetByRoute[rKey].push({
          vehicleType: v.vehicleType,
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
          capacityTons: v.capacityTons,
        });
      }
    }
  }

  // Finalize capability capacity ranges. Legacy quantity fields are not used.
  for (const bId of Object.keys(summaryMap)) {
    const summary = summaryMap[bId];
    if (summary.minCapacity !== null && summary.maxCapacity !== null) {
      summary.capacityRange =
        summary.minCapacity === summary.maxCapacity
          ? `${summary.minCapacity}T`
          : `${summary.minCapacity}–${summary.maxCapacity}T`;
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

