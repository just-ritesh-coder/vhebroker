const mongoose = require('mongoose');

const ProposalAutomationSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    frequency: { type: String, enum: ['daily', 'every2Days', 'every3Days', 'weekly'], default: 'weekly' },
    sendTime: { type: String, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Send time must use HH:mm format'], default: '10:00' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    maxEmails: { type: Number, min: 1, default: 1, validate: { validator: Number.isInteger, message: 'Maximum emails must be a whole number' } },
    emailsSent: { type: Number, min: 0, default: 0, validate: { validator: Number.isInteger, message: 'Emails sent must be a whole number' } },
    lastSentAt: { type: Date, default: null },
    nextSendAt: { type: Date, default: null },
    pausedAt: { type: Date, default: null },
    lastAttemptAt: { type: Date, default: null },
    lastAttemptOccurrenceKey: { type: String, default: '' },
    lastResult: { type: String, enum: ['pending', 'success', 'failure', 'invalid_email', null], default: null },
    lastError: { type: String, default: '' },
  },
  { _id: false }
);

const PartySchema = new mongoose.Schema(
  {
    companyName: { type: String, required: [true, 'Company name is required'], trim: true },
    contactPerson: { type: String, trim: true, default: '' },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please enter a valid email address'],
    },
    emails: {
      type: [{
        type: String,
        trim: true,
        lowercase: true,
        match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please enter a valid email address'],
      }],
      default: [],
    },
    mobile: { type: String, trim: true, default: '' },
    mobiles: {
      type: [String],
      default: [],
    },
    gstin: { type: String, trim: true, uppercase: true, default: '' },
    address: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    proposalAutomation: { type: ProposalAutomationSchema, default: () => ({}) },
  },
  { timestamps: true }
);

PartySchema.index({ companyName: 'text', contactPerson: 'text', email: 'text', mobile: 'text' });

module.exports = mongoose.model('Party', PartySchema);
