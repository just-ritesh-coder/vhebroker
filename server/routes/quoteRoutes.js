const express = require('express');
const mongoose = require('mongoose');
const { authenticateAny, requireAdmin, requireSectionAccess } = require('../middleware/auth');
const { getQuoteModels } = require('../models/quoteModels');

const router = express.Router();
router.use(authenticateAny);
router.use(requireSectionAccess('quotations'));

const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const handle = (action) => (req, res, next) => Promise.resolve().then(() => action(req, res)).catch(next);
const validId = (id) => mongoose.isValidObjectId(id) || (() => { throw fail('Invalid quotation ID.'); })();
const text = (value, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : '';

function quoteInput(body) {
  if (!body || typeof body !== 'object') throw fail('Quotation data is required.');
  const name = text(body.customer?.name, 200);
  const address = text(body.customer?.address, 1000);
  const quotationNo = text(body.quotationNo, 80);
  const date = new Date(body.date);
  const terms = text(body.termsAndConditions, 10000);
  if (!name || !address || !quotationNo || !Number.isFinite(date.getTime()) || !terms) {
    throw fail('Quotation number, date, customer name, address and terms are required.');
  }
  if (!Array.isArray(body.rates) || body.rates.length < 1 || body.rates.length > 100) {
    throw fail('At least one rate is required (maximum 100).');
  }
  const rates = body.rates.map((rate) => {
    const routeFrom = text(rate?.routeFrom, 200);
    const routeTo = text(rate?.routeTo, 200);
    const loadWeight = text(rate?.loadWeight, 500);
    const amount = Number(rate?.rate);
    const unit = text(rate?.unit, 100);
    if (!routeFrom || !routeTo || !loadWeight || !Number.isFinite(amount) || amount < 0 || !unit) {
      throw fail('Each rate needs a route, load/weight, non-negative amount and unit.');
    }
    return { routeFrom, routeTo, loadWeight, rate: `${amount} ${unit}`, remarks: text(rate?.remarks, 500) };
  });
  return {
    quotationNo,
    date,
    customer: {
      id: body.customer?.id,
      clientName: name,
      address,
      email: text(body.customer?.email, 200),
      phone: text(body.customer?.phone, 50),
    },
    table1: rates,
    termsAndConditions: terms.split('\n').map((line) => line.trim()).filter(Boolean),
  };
}

async function resolveCustomer(Customer, data) {
  if (data.id && mongoose.isValidObjectId(data.id)) {
    const existing = await Customer.findById(data.id);
    if (existing) return existing;
  }
  const existing = await Customer.findOne({ clientName: data.clientName });
  if (existing) return existing;
  return Customer.create(data);
}

router.get('/customers/search', handle(async (req, res) => {
  const { Customer } = getQuoteModels();
  const q = text(req.query.q, 100);
  if (!q) return res.json([]);
  const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const customers = await Customer.find({ $or: [{ clientName: regex }, { email: regex }, { phone: regex }] }).limit(10).lean();
  res.json(customers);
}));

router.get('/customers', handle(async (req, res) => {
  const { Customer } = getQuoteModels();
  res.json(await Customer.find().sort({ clientName: 1 }).lean());
}));

router.get('/settings', requireAdmin, handle(async (req, res) => {
  const { Settings } = getQuoteModels();
  res.json(await Settings.findOne({ key: 'default_settings' }).lean() || {
    defaultTerms: new Settings().defaultTerms, authorizedSignatory: 'For Veer Hanuman Express',
  });
}));

router.post('/settings', requireAdmin, handle(async (req, res) => {
  const { Settings } = getQuoteModels();
  if (!Array.isArray(req.body.defaultTerms) || req.body.defaultTerms.length > 100) throw fail('Invalid default terms.');
  const defaultTerms = req.body.defaultTerms.map((term) => text(term, 1000)).filter(Boolean);
  const authorizedSignatory = text(req.body.authorizedSignatory, 200);
  if (!authorizedSignatory) throw fail('Authorized signatory is required.');
  const settings = await Settings.findOneAndUpdate(
    { key: 'default_settings' },
    { defaultTerms, authorizedSignatory },
    { upsert: true, returnDocument: 'after', runValidators: true }
  );
  res.json(settings);
}));

const nextQuotationNumber = async (req, res) => {
  const { Quotation } = getQuoteModels();
  const year = new Date().getFullYear();
  const prefix = `VHE/${year}-${String(year + 1).slice(-2)}/`;
  const numbers = await Quotation.find({ quoteRefNo: { $regex: `^VHE/${year}-${String(year + 1).slice(-2)}/` } }, 'quoteRefNo').lean();
  const next = numbers.reduce((highest, { quoteRefNo }) => Math.max(highest, Number(quoteRefNo.slice(prefix.length)) || 0), 0) + 1;
  res.json({ quotationNo: `${prefix}${String(next).padStart(3, '0')}` });
};

router.get('/settings/quotation-number', requireAdmin, handle(nextQuotationNumber));
router.get('/quotations/next-number', handle(nextQuotationNumber));

router.get('/quotations', handle(async (req, res) => {
  const { Quotation } = getQuoteModels();
  res.json(await Quotation.find().populate('customer', 'clientName email phone').sort({ createdAt: -1 }).lean());
}));

router.get('/quotations/:id', handle(async (req, res) => {
  validId(req.params.id);
  const { Quotation } = getQuoteModels();
  const quote = await Quotation.findById(req.params.id).populate('customer').lean();
  if (!quote) throw fail('Quotation not found.', 404);
  res.json(quote);
}));

router.post('/quotations', handle(async (req, res) => {
  const { Customer, Quotation } = getQuoteModels();
  const data = quoteInput(req.body);
  const customer = await resolveCustomer(Customer, data.customer);
  try {
    const quote = await Quotation.create({ quoteRefNo: data.quotationNo, date: data.date, customer: customer._id, table1: data.table1, termsAndConditions: data.termsAndConditions });
    res.status(201).json({ message: 'Quotation created successfully', id: quote._id });
  } catch (error) {
    if (error.code === 11000) throw fail('Quotation number already exists. Refresh and try again.', 409);
    throw error;
  }
}));

router.put('/quotations/:id', requireAdmin, handle(async (req, res) => {
  validId(req.params.id);
  const { Customer, Quotation } = getQuoteModels();
  const data = quoteInput(req.body);
  const existing = await Quotation.findById(req.params.id);
  if (!existing) throw fail('Quotation not found.', 404);
  const customer = await resolveCustomer(Customer, data.customer);
  existing.date = data.date;
  existing.customer = customer._id;
  existing.table1 = data.table1;
  existing.termsAndConditions = data.termsAndConditions;
  res.json(await existing.save());
}));

router.delete('/quotations/:id', requireAdmin, handle(async (req, res) => {
  validId(req.params.id);
  const { Quotation } = getQuoteModels();
  const deleted = await Quotation.findByIdAndDelete(req.params.id);
  if (!deleted) throw fail('Quotation not found.', 404);
  res.json({ message: 'Quotation deleted successfully' });
}));

module.exports = router;
module.exports.quoteInput = quoteInput;
