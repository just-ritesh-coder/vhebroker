const { Broker } = require('../models');

function cityPattern(city) {
  const escaped = city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped}$`, 'i');
}

async function findRouteBrokers(req, res, next) {
  try {
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';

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
      .select('name contactPerson companyName mobile city state routes')
      .sort({ companyName: 1, _id: 1 })
      .lean();

    const results = brokers.map((broker) => {
      const route = broker.routes.find(({ from, to }) => corridor.from.test(from) && corridor.to.test(to));
      return {
        id: String(broker._id),
        companyName: broker.companyName,
        brokerName: broker.name || broker.contactPerson || broker.companyName,
        contactPerson: broker.contactPerson || broker.name,
        mobile: broker.mobile,
        city: broker.city,
        state: broker.state,
        matchedRoute: { from: route.from, to: route.to },
      };
    });

    return res.status(200).json({ success: true, data: { results, totalMatched: results.length } });
  } catch (error) {
    return next(error);
  }
}

module.exports = { findRouteBrokers };
