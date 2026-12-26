const mongoose = require('mongoose');

const ProposalEmailLogSchema = new mongoose.Schema(
  {
    party: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', required: true, index: true },
    partyNameSnapshot: { type: String, trim: true, default: undefined },
    recipientEmail: { type: String, required: true, trim: true, lowercase: true },
    recipientEmails: {
      type: [{ type: String, trim: true, lowercase: true }],
      default: [],
    },
    trigger: { type: String, enum: ['manual', 'scheduled'], required: true, index: true },
    emailFormat: { type: String, enum: ['first_time', 'daily'], default: undefined },
    scheduledOccurrence: { type: String, default: null, index: true },
    timestamp: { type: Date, default: Date.now, index: true },
    status: { type: String, enum: ['sent', 'failed'], required: true, index: true },
    failureReason: { type: String, default: '' },
    providerMessageId: { type: String, default: '' },
    provider: { type: String, enum: ['', 'brevo', 'smtp'], default: '' },
  },
  { timestamps: true }
);

ProposalEmailLogSchema.index({ party: 1, timestamp: -1 });
ProposalEmailLogSchema.index({ status: 1, timestamp: -1 });

module.exports = mongoose.model('ProposalEmailLog', ProposalEmailLogSchema);
