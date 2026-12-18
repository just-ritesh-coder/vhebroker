const mongoose = require('mongoose');
const { Vehicle, Broker } = require('../models');
const { validateVehicleInput } = require('../validators/vehicleValidator');
const { computeAvailabilityStatus } = require('../utils/availability');
const { runEmployeeBrokerUpdate } = require('../services/employeeBrokerUpdates');

/**
 * Escapes regex special characters
 */
const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Formats vehicle response with camelCase and snake_case aliases for frontend UI compatibility
 */
function formatVehicleResponse(vehicleDoc, brokerObj = null) {
  const v = vehicleDoc.toObject ? vehicleDoc.toObject() : { ...vehicleDoc };
  if (!v) return null;

  const b = brokerObj || v.broker;
  const brokerSummary =
    b && typeof b === 'object' && b._id
      ? {
          id: b._id,
          name: b.name || b.contactPerson || '',
          companyName: b.companyName || '',
          mobile: b.mobile || '',
          status: b.status || 'active',
          isArchived: Boolean(b.isArchived),
          routes: Array.isArray(b.routes) ? b.routes : [],
        }
      : null;

  const servesAllRoutes = v.servesAllRoutes !== undefined ? Boolean(v.servesAllRoutes) : true;
  const servedRoutes = servesAllRoutes
    ? (brokerSummary?.routes || [])
    : (Array.isArray(v.routes) ? v.routes : []);
  const firstRoute = servedRoutes.length > 0 ? servedRoutes[0] : null;
  const brokerAvailable = b !== null && b !== undefined &&
    (!brokerSummary || (brokerSummary.status === 'active' && !brokerSummary.isArchived));
  const availabilityStatus = v.isActive === false || !brokerAvailable
    ? 'Unavailable'
    : v.availabilityStatus;

  return {
    ...v,
    id: v._id,
    brokerSummary,
    broker_routes: brokerSummary?.routes || [],
    servesAllRoutes,
    serves_all_routes: servesAllRoutes,
    served_routes: servedRoutes,
    routes: Array.isArray(v.routes) ? v.routes : [],
    // Frontend sampleData aliases
    broker_id: brokerSummary?.id || v.broker,
    company_name: brokerSummary?.companyName || '',
    contact_person: brokerSummary?.name || '',
    broker_mobile: brokerSummary?.mobile || '',
    vehicle_type: v.vehicleType,
    weight_capacity: v.capacityTons,
    quantity: v.totalQuantity,
    available_quantity: v.availableQuantity,
    from_location: firstRoute ? firstRoute.from : '',
    to_location: firstRoute ? firstRoute.to : '',
    available_date: v.availableDate || null,
    notes: v.notes || '',
    availabilityStatus,
    status:
      availabilityStatus === 'Available'
        ? 'available'
        : availabilityStatus === 'Partially Available'
        ? 'partially_available'
        : 'booked',
  };
}

/**
 * GET /api/v1/vehicles
 * List vehicles with pagination, search, filters, and sort
 * Excludes vehicles of archived brokers by default
 */
const getVehicles = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const skip = (page - 1) * limit;

    // 1. By default, EXCLUDE vehicles belonging to archived brokers
    const nonArchivedBrokers = await Broker.find({ isArchived: false }).select(
      '_id name companyName mobile status isArchived'
    );
    const brokerMap = new Map();
    nonArchivedBrokers.forEach((b) => brokerMap.set(String(b._id), b));
    const nonArchivedBrokerIds = Array.from(brokerMap.keys());

    const query = {
      broker: { $in: nonArchivedBrokerIds },
    };

    // Filter by specific broker ID if passed
    if (req.query.broker || req.query.broker_id) {
      const bId = String(req.query.broker || req.query.broker_id);
      if (!mongoose.Types.ObjectId.isValid(bId)) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Invalid broker ID filter format',
            statusCode: 400,
          },
        });
      }
      query.broker = brokerMap.has(bId) ? bId : { $in: [] };
    }

    // Vehicle Type filter
    if (req.query.vehicleType && req.query.vehicleType !== 'All') {
      query.vehicleType = new RegExp(`^${escapeRegex(req.query.vehicleType.trim())}$`, 'i');
    }

    // Availability Status filter (supports single or comma-separated list e.g. "Available,Partially Available")
    if (req.query.availabilityStatus && req.query.availabilityStatus !== 'All') {
      const rawStatus = req.query.availabilityStatus.trim();
      const requestedStatuses = rawStatus.split(',').map((status) => status.trim().toLowerCase());
      if (requestedStatuses.some((status) => ['available', 'partially available'].includes(status))) {
        const activeBrokerIds = nonArchivedBrokers
          .filter((broker) => broker.status === 'active')
          .map((broker) => String(broker._id));
        if (typeof query.broker === 'string') {
          query.broker = activeBrokerIds.includes(String(query.broker)) ? query.broker : { $in: [] };
        } else {
          query.broker = { $in: activeBrokerIds };
        }
      }
      if (rawStatus.includes(',')) {
        const statuses = rawStatus.split(',').map((s) => s.trim());
        query.availabilityStatus = {
          $in: statuses.map((s) => new RegExp(`^${escapeRegex(s)}$`, 'i')),
        };
      } else {
        query.availabilityStatus = new RegExp(`^${escapeRegex(rawStatus)}$`, 'i');
      }
    }

    // Capacity range
    if (req.query.minCapacity !== undefined && req.query.minCapacity !== 'All') {
      const minC = Number(req.query.minCapacity);
      if (!isNaN(minC)) {
        query.capacityTons = { ...(query.capacityTons || {}), $gte: minC };
      }
    }
    if (req.query.maxCapacity !== undefined && req.query.maxCapacity !== 'All') {
      const maxC = Number(req.query.maxCapacity);
      if (!isNaN(maxC)) {
        query.capacityTons = { ...(query.capacityTons || {}), $lte: maxC };
      }
    }

    // Route from / to
    const routeFrom = req.query.from || req.query.from_location;
    const routeTo = req.query.to || req.query.to_location;
    if ((routeFrom && routeFrom !== 'All') || (routeTo && routeTo !== 'All')) {
      const brokerRouteFilter = { isArchived: false };
      if (routeFrom && routeFrom !== 'All' && routeTo && routeTo !== 'All') {
        brokerRouteFilter.routes = {
          $elemMatch: {
            from: new RegExp(`^${escapeRegex(routeFrom.trim())}$`, 'i'),
            to: new RegExp(`^${escapeRegex(routeTo.trim())}$`, 'i'),
          },
        };
      } else if (routeFrom && routeFrom !== 'All') {
        brokerRouteFilter['routes.from'] = new RegExp(`^${escapeRegex(routeFrom.trim())}$`, 'i');
      } else if (routeTo && routeTo !== 'All') {
        brokerRouteFilter['routes.to'] = new RegExp(`^${escapeRegex(routeTo.trim())}$`, 'i');
      }

      const matchingBrokers = await Broker.find(brokerRouteFilter).select('_id');
      const matchingBrokerIds = matchingBrokers.map((b) => b._id);

      const specificRouteMatch = {};
      if (routeFrom && routeFrom !== 'All') {
        specificRouteMatch.from = new RegExp(`^${escapeRegex(routeFrom.trim())}$`, 'i');
      }
      if (routeTo && routeTo !== 'All') {
        specificRouteMatch.to = new RegExp(`^${escapeRegex(routeTo.trim())}$`, 'i');
      }

      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { broker: { $in: matchingBrokerIds }, servesAllRoutes: { $ne: false } },
          { routes: { $elemMatch: specificRouteMatch }, servesAllRoutes: false },
        ],
      });
    }

    // Search q: searches broker name, companyName, vehicleType, and route cities
    if (req.query.q && typeof req.query.q === 'string' && req.query.q.trim()) {
      const escapedQ = escapeRegex(req.query.q.trim());
      const regexQ = new RegExp(escapedQ, 'i');

      // Find matching brokers for q
      const matchedBrokersForQ = await Broker.find({
        isArchived: false,
        $or: [
          { name: regexQ },
          { companyName: regexQ },
          { contactPerson: regexQ },
          { mobile: regexQ },
        ],
      }).distinct('_id');

      query.$or = [
        { broker: { $in: matchedBrokersForQ } },
        { vehicleType: regexQ },
        { 'routes.from': regexQ },
        { 'routes.to': regexQ },
      ];
    }

    // Sort
    let sortOptions = { createdAt: -1 };
    if (req.query.sort === 'capacity' || req.query.sort === 'capacity_desc') {
      sortOptions = { capacityTons: -1 };
    } else if (req.query.sort === 'capacity_asc') {
      sortOptions = { capacityTons: 1 };
    } else if (req.query.sort === 'oldest') {
      sortOptions = { createdAt: 1 };
    }

    const total = await Vehicle.countDocuments(query);
    const vehicles = await Vehicle.find(query)
      .populate('broker', 'name companyName mobile status isArchived routes')
      .sort(sortOptions)
      .skip(skip)
      .limit(limit);

    const formattedVehicles = vehicles.map((v) => formatVehicleResponse(v));

    return res.status(200).json({
      success: true,
      data: {
        vehicles: formattedVehicles,
        total,
        page,
        pages: Math.ceil(total / limit) || 1,
        limit,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/vehicles/:id
 * Single vehicle with brokerSummary
 */
const getVehicleById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Invalid vehicle ID format',
          statusCode: 400,
        },
      });
    }

    const vehicle = await Vehicle.findById(id).populate(
      'broker',
      'name companyName mobile status isArchived'
    );
    if (!vehicle) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Vehicle not found',
          statusCode: 404,
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: formatVehicleResponse(vehicle),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/vehicles
 * Create a new vehicle record
 */
const createVehicle = async (req, res, next) => {
  try {
    const rawBroker = req.body.broker !== undefined ? req.body.broker : req.body.broker_id;
    let broker = null;
    if (rawBroker && mongoose.Types.ObjectId.isValid(String(rawBroker))) {
      broker = await Broker.findById(rawBroker);
    }
    if (rawBroker && !broker) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Broker not found',
          statusCode: 404,
        },
      });
    }

    if (broker && broker.isArchived) {
      return res.status(409).json({
        success: false,
        error: {
          message: 'Cannot create vehicle for an archived broker. Please restore the broker first.',
          statusCode: 409,
          details: { brokerId: broker._id },
        },
      });
    }

    const validation = validateVehicleInput(req.body, false, broker ? broker.routes : []);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Validation failed',
          statusCode: 400,
          details: validation.errors,
        },
      });
    }

    const { sanitized } = validation;
    if (!broker) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Broker not found',
          statusCode: 404,
        },
      });
    }

    const { result: vehicle, updatesRemaining } = await runEmployeeBrokerUpdate({
      employeeId: req.employee?._id,
      brokerId: broker._id,
      brokerNameSnapshot: broker.companyName || broker.name || '',
      action: 'vehicle_add',
      mutate: async (session) => {
        const vehicle = new Vehicle(sanitized);
        await vehicle.save(session ? { session } : undefined);
        return vehicle;
      },
    });
    await vehicle.populate('broker', 'name companyName mobile status isArchived routes');

    return res.status(201).json({
      success: true,
      message: 'Vehicle created successfully',
      data: formatVehicleResponse(vehicle),
      ...(updatesRemaining !== null ? { updatesRemaining } : {}),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/vehicles/:id
 * Update vehicle fields (cannot change broker owner)
 */
const updateVehicle = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Invalid vehicle ID format',
          statusCode: 400,
        },
      });
    }

    const vehicle = await Vehicle.findById(id);
    if (!vehicle) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Vehicle not found',
          statusCode: 404,
        },
      });
    }

    // Check if client is trying to change broker owner
    const incomingBroker = req.body.broker || req.body.broker_id;
    if (incomingBroker && String(incomingBroker) !== String(vehicle.broker)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Cannot change the broker owner of an existing vehicle record',
          statusCode: 400,
        },
      });
    }

    const broker = await Broker.findById(vehicle.broker);
    const validation = validateVehicleInput(req.body, true, broker ? broker.routes : []);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Validation failed',
          statusCode: 400,
          details: validation.errors,
        },
      });
    }

    const { sanitized } = validation;
    delete sanitized.broker; // Keep broker unchanged

    Object.assign(vehicle, sanitized);
    await vehicle.save();
    await vehicle.populate('broker', 'name companyName mobile status isArchived routes');

    return res.status(200).json({
      success: true,
      message: 'Vehicle updated successfully',
      data: formatVehicleResponse(vehicle),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/vehicles/:id/quantity
 * Admin directly sets totalQuantity and/or availableQuantity
 */
const updateVehicleQuantity = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Invalid vehicle ID format',
          statusCode: 400,
        },
      });
    }

    const vehicle = await Vehicle.findById(id);
    if (!vehicle) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Vehicle not found',
          statusCode: 404,
        },
      });
    }

    const { totalQuantity, availableQuantity } = req.body;

    if (totalQuantity === undefined && availableQuantity === undefined) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Must provide totalQuantity and/or availableQuantity',
          statusCode: 400,
        },
      });
    }

    const newTotal =
      totalQuantity !== undefined ? Number(totalQuantity) : vehicle.totalQuantity;
    const newAvail =
      availableQuantity !== undefined ? Number(availableQuantity) : vehicle.availableQuantity;

    if (!Number.isInteger(newTotal) || newTotal < 0) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'totalQuantity must be an integer >= 0',
          statusCode: 400,
        },
      });
    }

    if (!Number.isInteger(newAvail) || newAvail < 0) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'availableQuantity must be an integer >= 0',
          statusCode: 400,
        },
      });
    }

    if (newAvail > newTotal) {
      return res.status(400).json({
        success: false,
        error: {
          message: `availableQuantity (${newAvail}) cannot exceed totalQuantity (${newTotal})`,
          statusCode: 400,
        },
      });
    }

    vehicle.totalQuantity = newTotal;
    vehicle.availableQuantity = newAvail;
    await vehicle.save();
    await vehicle.populate('broker', 'name companyName mobile status isArchived routes');

    return res.status(200).json({
      success: true,
      message: 'Vehicle quantities updated successfully',
      data: formatVehicleResponse(vehicle),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/vehicles/:id/book
 * Atomically decreases availableQuantity by count (default 1)
 */
const bookVehicle = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Invalid vehicle ID format',
          statusCode: 400,
        },
      });
    }

    const count = req.body.count !== undefined ? Number(req.body.count) : 1;
    if (!Number.isInteger(count) || count <= 0) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Booking count must be a positive integer',
          statusCode: 400,
        },
      });
    }

    const activeBrokerIds = await Broker.find({ isArchived: false, status: 'active' }).distinct('_id');

    // Atomic update: only succeeds for an active vehicle and broker with enough quantity.
    const vehicle = await Vehicle.findOneAndUpdate(
      {
        _id: id,
        broker: { $in: activeBrokerIds },
        isActive: true,
        availableQuantity: { $gte: count },
      },
      [
        {
          $set: {
            availableQuantity: { $subtract: ['$availableQuantity', count] },
          },
        },
        {
          $set: {
            availabilityStatus: {
              $cond: [
                {
                  $or: [
                    { $eq: ['$isActive', false] },
                    { $eq: [{ $subtract: ['$availableQuantity', 0] }, 0] },
                  ],
                },
                'Unavailable',
                {
                  $cond: [
                    { $lt: ['$availableQuantity', '$totalQuantity'] },
                    'Partially Available',
                    'Available',
                  ],
                },
              ],
            },
          },
        },
      ],
      { returnDocument: 'after' }
    ).populate('broker', 'name companyName mobile status isArchived routes');

    if (!vehicle) {
      // Check whether missing or insufficient quantity
      const existing = await Vehicle.findById(id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'Vehicle not found',
            statusCode: 404,
          },
        });
      }

      if (!existing.isActive) {
        return res.status(409).json({
          success: false,
          error: { message: 'Cannot book a deactivated vehicle.', statusCode: 409 },
        });
      }

      const existingBroker = await Broker.findById(existing.broker).select('status isArchived');
      if (!existingBroker || existingBroker.isArchived || existingBroker.status !== 'active') {
        return res.status(409).json({
          success: false,
          error: { message: 'Cannot book a vehicle for an inactive or archived broker.', statusCode: 409 },
        });
      }

      return res.status(400).json({
        success: false,
        error: {
          message: `Cannot book ${count} vehicle(s). Only ${existing.availableQuantity} available.`,
          statusCode: 400,
          details: {
            requested: count,
            available: existing.availableQuantity,
          },
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: `Successfully booked ${count} vehicle(s)`,
      data: formatVehicleResponse(vehicle),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/vehicles/:id/release
 * Atomically increases availableQuantity by count (default 1)
 */
const releaseVehicle = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Invalid vehicle ID format',
          statusCode: 400,
        },
      });
    }

    const count = req.body.count !== undefined ? Number(req.body.count) : 1;
    if (!Number.isInteger(count) || count <= 0) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Release count must be a positive integer',
          statusCode: 400,
        },
      });
    }

    // Atomic update: only succeeds if availableQuantity + count <= totalQuantity
    const vehicle = await Vehicle.findOneAndUpdate(
      {
        _id: id,
        $expr: {
          $lte: [{ $add: ['$availableQuantity', count] }, '$totalQuantity'],
        },
      },
      [
        {
          $set: {
            availableQuantity: { $add: ['$availableQuantity', count] },
          },
        },
        {
          $set: {
            availabilityStatus: {
              $cond: [
                { $eq: ['$isActive', false] },
                'Unavailable',
                {
                  $cond: [
                    { $eq: ['$availableQuantity', '$totalQuantity'] },
                    'Available',
                    'Partially Available',
                  ],
                },
              ],
            },
          },
        },
      ],
      { returnDocument: 'after' }
    ).populate('broker', 'name companyName mobile status isArchived routes');

    if (!vehicle) {
      const existing = await Vehicle.findById(id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'Vehicle not found',
            statusCode: 404,
          },
        });
      }

      return res.status(400).json({
        success: false,
        error: {
          message: `Cannot release ${count} vehicle(s). Would exceed total quantity of ${existing.totalQuantity} (currently ${existing.availableQuantity} available).`,
          statusCode: 400,
          details: {
            requested: count,
            available: existing.availableQuantity,
            totalQuantity: existing.totalQuantity,
          },
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: `Successfully released ${count} vehicle(s)`,
      data: formatVehicleResponse(vehicle),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/vehicles/:id/active
 * Admin toggles isActive true/false
 */
const toggleVehicleActive = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Invalid vehicle ID format',
          statusCode: 400,
        },
      });
    }

    if (req.body.isActive === undefined) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Field isActive (boolean) is required',
          statusCode: 400,
        },
      });
    }

    if (typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: { message: 'Field isActive must be a boolean.', statusCode: 400 },
      });
    }

    const vehicle = await Vehicle.findById(id);
    if (!vehicle) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Vehicle not found',
          statusCode: 404,
        },
      });
    }

    vehicle.isActive = req.body.isActive;
    await vehicle.save();
    await vehicle.populate('broker', 'name companyName mobile status isArchived routes');

    return res.status(200).json({
      success: true,
      message: `Vehicle marked as ${vehicle.isActive ? 'active' : 'inactive'}`,
      data: formatVehicleResponse(vehicle),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/v1/vehicles/:id
 * Permanently deletes the vehicle record
 */
const deleteVehicle = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Invalid vehicle ID format',
          statusCode: 400,
        },
      });
    }

    const deleted = await Vehicle.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Vehicle not found',
          statusCode: 404,
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Vehicle deleted permanently',
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/brokers/:id/vehicles
 * Convenience endpoint for listing vehicles belonging to one broker
 */
const getBrokerVehicles = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Invalid broker ID format',
          statusCode: 400,
        },
      });
    }

    const broker = await Broker.findById(id);
    if (!broker) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Broker not found',
          statusCode: 404,
        },
      });
    }

    const vehicles = await Vehicle.find({ broker: id }).sort({ createdAt: -1 });
    const formattedVehicles = vehicles.map((v) => formatVehicleResponse(v, broker));

    return res.status(200).json({
      success: true,
      data: {
        vehicles: formattedVehicles,
        total: formattedVehicles.length,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/vehicles/stats
 * Fleet breakdown by vehicleType for non-archived brokers
 */
const getVehicleStats = async (req, res, next) => {
  try {
    const activeBrokerIds = await Broker.find({ isArchived: false, status: 'active' }).distinct('_id');
    const breakdownAgg = await Vehicle.aggregate([
      {
        $match: {
          broker: { $in: activeBrokerIds },
          isActive: true,
        },
      },
      {
        $group: {
          _id: '$vehicleType',
          totalQuantity: { $sum: '$totalQuantity' },
          availableQuantity: { $sum: '$availableQuantity' },
          count: { $sum: 1 },
        },
      },
    ]);

    const breakdown = {};
    let totalVehicles = 0;
    breakdownAgg.forEach((item) => {
      const type = item._id || 'Other';
      breakdown[type] = item.totalQuantity;
      totalVehicles += item.totalQuantity;
    });

    return res.status(200).json({
      success: true,
      data: {
        breakdown,
        totalVehicles,
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  formatVehicleResponse,
  getVehicles,
  getVehicleById,
  getVehicleStats,
  createVehicle,
  updateVehicle,
  updateVehicleQuantity,
  bookVehicle,
  releaseVehicle,
  toggleVehicleActive,
  deleteVehicle,
  getBrokerVehicles,
};

