const mongoose = require('mongoose');

const EmployeeSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Employee name is required'], trim: true },
    username: {
      type: String,
      required: [true, 'Employee username is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9._-]{3,64}$/, 'Please enter a valid username'],
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address'],
    },
    mobile: { type: String, trim: true, default: '' },
    passwordHash: { type: String, required: [true, 'Password hash is required'], select: false },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    canManageBrokers: { type: Boolean, default: false, index: true },
    sectionPermissions: { type: [String], default: [] },
    permissionAudit: [{
      changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
      previous: { type: [String], default: [] },
      next: { type: [String], default: [] },
      changedAt: { type: Date, default: Date.now },
    }],
    lastLoginAt: { type: Date, default: null },
    tokenVersion: { type: Number, default: 0, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

EmployeeSchema.index({ email: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Employee', EmployeeSchema);
