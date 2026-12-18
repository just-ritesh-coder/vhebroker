const { LRParty } = require('../models');

const normalizeName = (value) => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function listLRParties(req, res, next) {
  try {
    const q = normalizeName(req.query.q);
    const filter = q ? { normalizedName: new RegExp(escapeRegex(q), 'i') } : {};
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const [parties, total] = await Promise.all([
      LRParty.find(filter).select('name contactNumber').sort({ normalizedName: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      LRParty.countDocuments(filter),
    ]);
    return res.json({ success: true, data: { parties, total, page, pages: Math.ceil(total / limit) } });
  } catch (error) { return next(error); }
}

module.exports = { listLRParties, normalizeName };
