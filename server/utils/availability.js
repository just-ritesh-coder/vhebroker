/**
 * Compute vehicle availabilityStatus
 *
 * Rules:
 * - "Unavailable": isActive is false OR availableQuantity === 0
 * - "Partially Available": 0 < availableQuantity < totalQuantity (and isActive is true)
 * - "Available": availableQuantity === totalQuantity and isActive is true
 *
 * @param {Object} vehicle
 * @param {number} vehicle.totalQuantity
 * @param {number} vehicle.availableQuantity
 * @param {boolean} [vehicle.isActive=true]
 * @returns {"Available" | "Partially Available" | "Unavailable"}
 */
function computeAvailabilityStatus({ totalQuantity, availableQuantity, isActive = true }) {
  if (!isActive || availableQuantity === 0 || totalQuantity === 0) {
    return 'Unavailable';
  }

  if (availableQuantity > 0 && availableQuantity < totalQuantity) {
    return 'Partially Available';
  }

  if (availableQuantity >= totalQuantity) {
    return 'Available';
  }

  return 'Unavailable';
}

module.exports = {
  computeAvailabilityStatus,
};

