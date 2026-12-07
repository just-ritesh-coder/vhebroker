const mongoose = require('mongoose');
const { getQuoteDB } = require('../config/quoteDb');

const customerSchema = new mongoose.Schema({
  clientName: { type: String, required: true },
  address: { type: String, required: true },
  email: String,
  phone: String,
}, { timestamps: true });

const chargeSchema = new mongoose.Schema({
  routeFrom: { type: String, required: true },
  routeTo: { type: String, required: true },
  loadWeight: { type: String, required: true },
  rate: { type: String, required: true },
  remarks: String,
});

const quotationSchema = new mongoose.Schema({
  quoteRefNo: { type: String, required: true, unique: true },
  date: { type: Date, default: Date.now },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
  table1: [chargeSchema],
  table2: [chargeSchema],
  termsAndConditions: { type: [String], default: [
    'All rates mentioned are exclusive of taxes.',
    'Charges for loading and unloading are additional unless expressly included.',
    'Payment Terms;- 30 DAYS.',
    'Estimated Transit Duration: __________.',
    'Validity of Quotation: 365 days.',
  ] },
}, { timestamps: true });

const settingsSchema = new mongoose.Schema({
  key: { type: String, default: 'default_settings', unique: true },
  defaultTerms: { type: [String], default: [
    'All rates mentioned are exclusive of taxes.',
    'Charges for loading and unloading are additional unless expressly included.',
    'Payment Terms;- 30 DAYS.',
    'Estimated Transit Duration: __________.',
    'Validity of Quotation: 365 days.',
  ] },
  authorizedSignatory: { type: String, default: 'For Veer Hanuman Express' },
}, { timestamps: true });

const getQuoteModels = () => {
  const db = getQuoteDB();
  return {
    Customer: db.models.Customer || db.model('Customer', customerSchema),
    Quotation: db.models.Quotation || db.model('Quotation', quotationSchema),
    Settings: db.models.Settings || db.model('Settings', settingsSchema),
  };
};

module.exports = { getQuoteModels };
