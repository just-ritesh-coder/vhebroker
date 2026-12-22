const test = require('node:test');
const assert = require('node:assert/strict');
const { Load } = require('../models');
const { getStats } = require('../controllers/loadController');

test('Load stats use the same India-time E-Way ranges as list filters', async () => {
  const originalCount = Load.countDocuments;
  const originalAggregate = Load.aggregate;
  const filters = [];
  Load.countDocuments = async (filter) => {
    filters.push(filter);
    const expiry = filter?.$or?.[0]?.ewayBillExpiresAt;
    if (expiry?.$gte && expiry?.$lt) return 2;
    if (expiry?.$lt) return 3;
    if (expiry?.$gte) return 4;
    return 0;
  };
  Load.aggregate = async () => [];
  const response = { status() { return this; }, json(body) { this.body = body; return this; } };
  try {
    await getStats({}, response, (error) => { throw error; });
    assert.deepEqual({ soon: response.body.data.ewayExpiringSoon, today: response.body.data.ewayExpiresToday, expired: response.body.data.ewayExpired }, { soon: 4, today: 2, expired: 3 });
    const expiryFilters = filters.filter((filter) => filter?.$or?.[0]?.ewayBillExpiresAt);
    assert.equal(expiryFilters.length, 3);
    assert.ok(expiryFilters.every((filter) => filter.status.$ne === 'completed' && filter.$or.length === 2 && filter.$or[0].ewayBillNumber.$exists && filter.$or[0].ewayBillNumber.$nin.includes('') && filter.$or[1].ewayBills.$elemMatch.number.$exists));
  } finally {
    Load.countDocuments = originalCount;
    Load.aggregate = originalAggregate;
  }
});
