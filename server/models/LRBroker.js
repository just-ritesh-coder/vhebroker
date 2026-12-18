const mongoose = require('mongoose');

function normalizeName(value = '') { return String(value).normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en'); }
function normalizeContact(value = '') { return String(value).replace(/\D/g, ''); }

const LRBrokerSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  contactNumber: { type: String, trim: true, default: '', maxlength: 50 },
  normalizedName: { type: String, required: true, trim: true },
  normalizedContact: { type: String, trim: true, default: '' },
}, { timestamps: true });

LRBrokerSchema.index({ normalizedName: 1 }, { unique: true });
LRBrokerSchema.index({ normalizedContact: 1 });
LRBrokerSchema.statics.normalizeName = normalizeName;
LRBrokerSchema.statics.normalizeContact = normalizeContact;

module.exports = mongoose.models.LRBroker || mongoose.model('LRBroker', LRBrokerSchema);
