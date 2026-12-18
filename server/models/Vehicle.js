const mongoose = require('mongoose');
const { computeAvailabilityStatus } = require('../utils/availability');

const VehicleRouteSchema = new mongoose.Schema(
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
  },
  { _id: false }
);

const VehicleSchema = new mongoose.Schema(
  {
    broker: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Broker',
      required: [true, 'Broker reference is required'],
    },
    vehicleType: {
      type: String,
      required: [true, 'Vehicle type is required'],
      trim: true,
    },
    capacityTons: {
      type: Number,
      required: [true, 'Capacity in tons is required'],
      min: [0.1, 'Capacity must be greater than 0'],
    },
    totalQuantity: {
      type: Number,
      // Legacy inventory field. Capability records do not require quantities.
      required: false,
      min: [0, 'Total quantity cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Total quantity must be an integer',
      },
    },
    availableQuantity: {
      type: Number,
      // Legacy inventory field. Kept optional for backward compatibility.
      required: false,
      min: [0, 'Available quantity cannot be negative'],
      validate: {
        validator: function (value) {
          if (!Number.isInteger(value)) return false;
          if (this.totalQuantity !== undefined) {
            return value <= this.totalQuantity;
          }
          return true;
        },
        message: 'Available quantity must be an integer and cannot exceed total quantity',
      },
    },
    routes: {
      type: [VehicleRouteSchema],
      default: [],
    },
    servesAllRoutes: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    availableDate: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    availabilityStatus: {
      type: String,
      enum: ['Available', 'Partially Available', 'Unavailable'],
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
VehicleSchema.index({ broker: 1 });
VehicleSchema.index({ vehicleType: 1 });
VehicleSchema.index({ availabilityStatus: 1 });
VehicleSchema.index({ 'routes.from': 1, 'routes.to': 1 });
VehicleSchema.index({ broker: 1, availabilityStatus: 1 });

/**
 * Pre-save hook: automatically calculate and set availabilityStatus
 */
function validateAndSetAvailabilityStatus() {
  if (this.availableQuantity !== undefined && this.totalQuantity !== undefined && this.availableQuantity > this.totalQuantity) {
    throw new Error('Available quantity cannot exceed total quantity');
  }

  if (this.availableQuantity !== undefined && this.totalQuantity !== undefined) {
    this.availabilityStatus = computeAvailabilityStatus({
      totalQuantity: this.totalQuantity,
      availableQuantity: this.availableQuantity,
      isActive: this.isActive,
    });
  }

}
VehicleSchema.pre('save', validateAndSetAvailabilityStatus);

/**
 * Pre-findOneAndUpdate hook: update availabilityStatus if quantities or isActive are modified
 */
async function updateAvailabilityStatusBeforeFindOneAndUpdate() {
  const update = this.getUpdate();
  if (!update) return;

  const fields = update.$set ? { ...update, ...update.$set } : update;

  const hasQtyUpdate =
    fields.totalQuantity !== undefined ||
    fields.availableQuantity !== undefined ||
    fields.isActive !== undefined;

  if (hasQtyUpdate) {
    const docToUpdate = await this.model.findOne(this.getQuery());
    if (docToUpdate) {
      const totalQuantity =
        fields.totalQuantity !== undefined ? fields.totalQuantity : docToUpdate.totalQuantity;
      const availableQuantity =
        fields.availableQuantity !== undefined
          ? fields.availableQuantity
          : docToUpdate.availableQuantity;
      const isActive =
        fields.isActive !== undefined ? fields.isActive : docToUpdate.isActive;

      if (availableQuantity !== undefined && totalQuantity !== undefined && availableQuantity > totalQuantity) {
        throw new Error('Available quantity cannot exceed total quantity');
      }

      const status = availableQuantity !== undefined && totalQuantity !== undefined
        ? computeAvailabilityStatus({ totalQuantity, availableQuantity, isActive })
        : undefined;

      if (update.$set) {
        if (status) update.$set.availabilityStatus = status;
      } else {
        if (status) update.availabilityStatus = status;
      }
    }
  }

}
VehicleSchema.pre('findOneAndUpdate', updateAvailabilityStatusBeforeFindOneAndUpdate);

module.exports = mongoose.model('Vehicle', VehicleSchema);
