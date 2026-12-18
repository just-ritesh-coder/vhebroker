const mongoose = require('mongoose');

const EmployeeBrokerUpdateQuotaSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, required: true },
  // No ref or cascade: the historical per-pair usage remains after Broker deletion.
  broker: { type: mongoose.Schema.Types.ObjectId, required: true },
  used: { type: Number, required: true, default: 0, min: 0, max: 3 },
}, { timestamps: true });

EmployeeBrokerUpdateQuotaSchema.index({ employee: 1, broker: 1 }, { unique: true });

module.exports = mongoose.model('EmployeeBrokerUpdateQuota', EmployeeBrokerUpdateQuotaSchema);
