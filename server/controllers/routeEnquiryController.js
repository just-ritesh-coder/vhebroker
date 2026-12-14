const { Broker } = require('../models');
const { cityPattern, matchBrokerToRouteEnquiry } = require('../utils/routeCapabilityMatching');

async function findRouteBrokers(req, res, next) {
  try {
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const vehicleType = typeof req.query.vehicleType === 'string' ? req.query.vehicleType.trim() : '';
    const minCapacity = Number(req.query.minCapacity || req.query.weight);
    const capacityUnit = typeof req.query.capacityUnit === 'string' ? req.query.capacityUnit.trim() : 'MT';

    if (!from || !to) {
      return res.status(400).json({
        success: false,
        error: { message: 'Enter both an origin and a destination city.', statusCode: 400 },
      });
    }

    const corridor = { from: cityPattern(from), to: cityPattern(to) };
    const brokers = await Broker.find({
      status: 'active',
      isArchived: false,
      routes: { $elemMatch: corridor },
    })
      .select('name contactPerson companyName mobile city state routes vehicleTypes vehicleCapabilities')
      .sort({ companyName: 1, _id: 1 })
      .lean();

    // Broker document identity is stable when several route/capability entries match.
    const seen = new Set();
    const results = [];
    for (const broker of brokers) {
      const id = String(broker._id);
      if (seen.has(id)) continue;
      seen.add(id);

      const match = matchBrokerToRouteEnquiry(broker, { from, to, vehicleType, minCapacity, capacityUnit });
      if (!match) continue;
      const firstCapability = match.matchingCapabilities[0] || {};
      results.push({
        id,
        companyName: broker.companyName,
        brokerName: broker.name || broker.contactPerson || broker.companyName,
        contactPerson: broker.contactPerson || broker.name,
        mobile: broker.mobile,
        city: broker.city,
        state: broker.state,
        matchedRoute: match.matchedRoute,
        matchedRoutes: match.matchedRoutes,
        matchingCapabilities: match.matchingCapabilities.map((capability) => ({
          ...capability,
          capacityTons: capability.source === 'legacy' && capability.capacity != null ? Number(capability.capacity) : null,
        })),
        vehicleType: firstCapability.vehicleType,
        capacity: firstCapability.capacity,
        capacityUnit: firstCapability.capacityUnit,
        capacityTons: firstCapability.source === 'legacy' && firstCapability.capacity != null ? Number(firstCapability.capacity) : null,
        vehicleMatchStatus: match.vehicleMatchStatus,
        capacityMatchStatus: match.capacityMatchStatus,
        matchQuality: match.matchQuality,
      });
    }

    return res.status(200).json({ success: true, data: { results, totalMatched: results.length } });
  } catch (error) {
    return next(error);
  }
}

module.exports = { findRouteBrokers };
