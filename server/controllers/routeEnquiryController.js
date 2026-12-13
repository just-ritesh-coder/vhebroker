const { Broker } = require('../models');

function cityPattern(city) {
  const escaped = city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped}$`, 'i');
}

async function findRouteBrokers(req, res, next) {
  try {
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const vehicleType = typeof req.query.vehicleType === 'string' ? req.query.vehicleType.trim() : '';
    const minCapacity = Number(req.query.minCapacity || req.query.weight);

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
      .select('name contactPerson companyName mobile city state routes vehicleCapabilities')
      .sort({ companyName: 1, _id: 1 })
      .lean();

    // A broker is the result identity.  Matching several capabilities must not
    // create several rows for the same MongoDB document.
    const results = brokers.flatMap((broker) => {
      const route = broker.routes.find(({ from, to }) => corridor.from.test(from) && corridor.to.test(to));
      const capabilities = (broker.vehicleCapabilities || []).filter((capability) =>
        (!vehicleType || vehicleType.toLowerCase() === 'all' || capability.vehicleType?.toLowerCase() === vehicleType.toLowerCase()) &&
        (!Number.isFinite(minCapacity) || minCapacity <= 0 || Number(capability.capacityTons) >= minCapacity)
      );
      // A broker with no capability entry remains visible for route contact;
      // matching never depends on legacy quantity/availability fields.
      if (!capabilities.length && (broker.vehicleCapabilities || []).length > 0) return [];
      const matchedCapabilities = capabilities.length ? capabilities : [{ vehicleType: null, capacityTons: null }];
      const firstCapability = matchedCapabilities[0];
      return [{
        id: String(broker._id),
        companyName: broker.companyName,
        brokerName: broker.name || broker.contactPerson || broker.companyName,
        contactPerson: broker.contactPerson || broker.name,
        mobile: broker.mobile,
        city: broker.city,
        state: broker.state,
        matchedRoute: { from: route.from, to: route.to },
        // Preserve every useful match while keeping one result per broker.
        matchingCapabilities: matchedCapabilities.map(({ vehicleType, capacityTons }) => ({ vehicleType, capacityTons })),
        vehicleType: firstCapability.vehicleType,
        capacityTons: firstCapability.capacityTons,
      }];
    });

    return res.status(200).json({ success: true, data: { results, totalMatched: results.length } });
  } catch (error) {
    return next(error);
  }
}

module.exports = { findRouteBrokers };
