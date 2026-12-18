const mongoose = require('mongoose');
const vehicleCapabilityTypes = require('../vehicleCapabilityTypes.json');

const RouteSchema = new mongoose.Schema(
  {
    from: {
      type: String,
      required: true,
      trim: true,
    },
    to: {
      type: String,
      required: true,
      trim: true,
    },
    // Route-specific capability fields are optional for legacy Broker records.
    vehicleType: { type: String, trim: true, maxlength: 100 },
    capacity: { type: String, trim: true, maxlength: 50 },
    capacityUnit: { type: String, enum: ['MT', 'KG', 'Ton'] },
    containerDetails: { type: String, trim: true, maxlength: 200 },
  },
  { _id: false }
);

const VehicleCapabilitySchema = new mongoose.Schema(
  {
    vehicleType: { type: String, required: true, enum: vehicleCapabilityTypes },
    capacityTons: {
      type: Number,
      required: true,
      validate: {
        validator: (value) => Number.isFinite(value) && value > 0,
        message: 'Capacity must be a positive number in MT',
      },
    },
  },
  { _id: false }
);

const BrokerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Broker name is required'],
      trim: true,
    },
    companyName: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
    },
    contactPerson: {
      type: String,
      trim: true,
    },
    mobile: {
      type: String,
      required: [true, 'Mobile number is required'],
      trim: true,
      match: [/^[6-9]\d{9}$/, 'Please enter a valid 10-digit Indian mobile number'],
    },
    alternateMobile: {
      type: String,
      trim: true,
      match: [/^[6-9]\d{9}$/, 'Please enter a valid 10-digit Indian mobile number'],
      default: null,
    },
    gstin: {
      type: String,
      uppercase: true,
      trim: true,
      match: [
        /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
        'Please enter a valid 15-character GSTIN',
      ],
    },
    city: {
      type: String,
      trim: true,
    },
    state: {
      type: String,
      trim: true,
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    vehicleTypes: {
      type: [String],
      default: [],
    },
    vehicleCapabilities: {
      type: [VehicleCapabilitySchema],
      default: [],
    },
    routes: {
      type: [RouteSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    archivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
BrokerSchema.index({ mobile: 1 }, { unique: true });
BrokerSchema.index({ gstin: 1 }, { unique: true, sparse: true });
BrokerSchema.index({ 'routes.from': 1, 'routes.to': 1 });
BrokerSchema.index({
  name: 'text',
  companyName: 'text',
  city: 'text',
});

module.exports = mongoose.model('Broker', BrokerSchema);
