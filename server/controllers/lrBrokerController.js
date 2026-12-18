const { LRBroker } = require('../models');

const normalizeName = (value) => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function listLRBrokers(req, res, next) {
  try {
    const q = normalizeName(req.query.q);
    const filter = q ? { normalizedName: new RegExp(escapeRegex(q), 'i') } : {};
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const [brokers, total] = await Promise.all([
      LRBroker.find(filter).select('name contactNumber').sort({ normalizedName: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      LRBroker.countDocuments(filter),
    ]);
    return res.json({ success: true, data: { brokers, total, page, pages: Math.ceil(total / limit) } });
  } catch (error) { return next(error); }
}

module.exports = { listLRBrokers, normalizeName };
