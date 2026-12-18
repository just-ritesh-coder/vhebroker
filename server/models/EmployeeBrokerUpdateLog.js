const mongoose = require('mongoose');

const EmployeeBrokerUpdateLogSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  employeeNameSnapshot: { type: String, default: '' },
  // Kept as a plain ObjectId so audit history survives Broker deletion.
  broker: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  brokerNameSnapshot: { type: String, default: '' },
  action: { type: String, enum: ['broker_edit', 'vehicle_add', 'activate', 'deactivate'], required: true },
  timestamp: { type: Date, default: Date.now, required: true },
}, { versionKey: false });

EmployeeBrokerUpdateLogSchema.index({ employee: 1, broker: 1, timestamp: -1 });

module.exports = mongoose.model('EmployeeBrokerUpdateLog', EmployeeBrokerUpdateLogSchema);
