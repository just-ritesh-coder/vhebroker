const mongoose = require('mongoose');

function normalizeName(value = '') { return String(value).normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en'); }
function normalizeContact(value = '') { return String(value).replace(/\D/g, ''); }

const LRPartySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  contactNumber: { type: String, trim: true, default: '', maxlength: 50 },
  normalizedName: { type: String, required: true, trim: true },
  normalizedContact: { type: String, trim: true, default: '' },
}, { timestamps: true });

LRPartySchema.index({ normalizedName: 1 }, { unique: true });
LRPartySchema.index({ normalizedContact: 1 });
LRPartySchema.statics.normalizeName = normalizeName;
LRPartySchema.statics.normalizeContact = normalizeContact;

module.exports = mongoose.models.LRParty || mongoose.model('LRParty', LRPartySchema);
