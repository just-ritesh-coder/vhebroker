const mongoose = require('mongoose');
const { Broker, Vehicle } = require('../models');
const { validateBrokerInput } = require('../validators/brokerValidator');
const {
  computeBrokersVehicleSummary,
  formatBrokerResponse,
} = require('../utils/brokerSummary');

/**
 * Escapes special characters for safe regular expression queries
 */
const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * GET /api/v1/brokers
 * List brokers with pagination, search, filters, sort, and vehicle summary
 */
const getBrokers = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const skip = (page - 1) * limit;

    const query = {};

    // Archive filter (default: non-archived only)
    if (req.query.archived === 'true') {
      query.isArchived = true;
    } else {
      query.isArchived = false;
    }

    // Status filter (active / inactive)
    if (req.query.status && ['active', 'inactive'].includes(req.query.status.toLowerCase())) {
      query.status = req.query.status.toLowerCase();
    }

    // City & State filters
    if (req.query.city && req.query.city !== 'All') {
      query.city = new RegExp(`^${escapeRegex(req.query.city.trim())}$`, 'i');
    }
    if (req.query.state && req.query.state !== 'All') {
      query.state = new RegExp(`^${escapeRegex(req.query.state.trim())}$`, 'i');
    }

    // Search query q
    if (req.query.q && typeof req.query.q === 'string' && req.query.q.trim()) {
      const escaped = escapeRegex(req.query.q.trim());
      const regex = new RegExp(escaped, 'i');
      query.$or = [
        { name: regex },
        { companyName: regex },
        { contactPerson: regex },
        { mobile: regex },
        { gstin: regex },
        { city: regex },
        { 'routes.from': regex },
        { 'routes.to': regex },
      ];
    }

    // Filter by broker routes (service capability)
    const routeFrom = req.query.from || req.query.routeFrom;
    const routeTo = req.query.to || req.query.routeTo;
    let filterFrom = null;
    let filterTo = null;

    if (routeFrom && routeFrom !== 'All') {
      filterFrom = new RegExp(`^${escapeRegex(routeFrom.trim())}$`, 'i');
    }
    if (routeTo && routeTo !== 'All') {
      filterTo = new RegExp(`^${escapeRegex(routeTo.trim())}$`, 'i');
    }

    if (req.query.route && req.query.route !== 'All') {
      const sep = req.query.route.includes('→')
        ? '→'
        : req.query.route.includes('->')
        ? '->'
        : req.query.route.includes('-')
        ? '-'
        : null;
      if (sep) {
        const [fromPart, toPart] = req.query.route.split(sep).map((s) => s.trim());
        if (fromPart) filterFrom = new RegExp(`^${escapeRegex(fromPart)}$`, 'i');
        if (toPart) filterTo = new RegExp(`^${escapeRegex(toPart)}$`, 'i');
      }
    }

    if (filterFrom && filterTo) {
      query.routes = { $elemMatch: { from: filterFrom, to: filterTo } };
    } else if (filterFrom) {
      query['routes.from'] = filterFrom;
    } else if (filterTo) {
      query['routes.to'] = filterTo;
    }

    // Filter by vehicle attributes (e.g. vehicleType)
    if (req.query.vehicleType && req.query.vehicleType !== 'All') {
      const vehicleConditions = {
        isActive: true,
        vehicleType: new RegExp(`^${escapeRegex(req.query.vehicleType.trim())}$`, 'i'),
      };
      const matchedBrokerIds = await Vehicle.distinct('broker', vehicleConditions);
      query._id = { $in: matchedBrokerIds };
    }

    // Sort order
    let sortOptions = { createdAt: -1 }; // default: newest
    if (req.query.sort === 'name A-Z' || req.query.sort === 'name_asc') {
      sortOptions = { companyName: 1 };
    } else if (req.query.sort === 'name Z-A' || req.query.sort === 'name_desc') {
      sortOptions = { companyName: -1 };
    } else if (req.query.sort === 'oldest') {
      sortOptions = { createdAt: 1 };
    }

    // Availability is computed from vehicle records, so apply that filter before
    // pagination to keep the result count and page boundaries accurate.
    const hasAvailabilityFilter = req.query.availability && req.query.availability !== 'All';
    let brokers;
    let total;
    let summaryMap;

    if (hasAvailabilityFilter) {
      const allCandidates = await Broker.find(query).sort(sortOptions);
      const brokerStatusMap = Object.fromEntries(
        allCandidates.map((broker) => [String(broker._id), broker.status])
      );
      const allSummaries = await computeBrokersVehicleSummary(
        allCandidates.map((broker) => broker._id),
        brokerStatusMap
      );
      const availTarget = String(req.query.availability).trim().toLowerCase();
      const filteredCandidates = allCandidates.filter((broker) => {
        const currentAvail = (allSummaries[String(broker._id)]?.availabilityStatus || '').toLowerCase();
        if (availTarget === 'available') return currentAvail === 'available';
        if (availTarget === 'partially available' || availTarget === 'partial') {
          return currentAvail === 'partially available';
        }
        if (availTarget === 'unavailable') return currentAvail === 'unavailable';
        return true;
      });

      total = filteredCandidates.length;
      brokers = filteredCandidates.slice(skip, skip + limit);
      summaryMap = Object.fromEntries(
        brokers.map((broker) => [String(broker._id), allSummaries[String(broker._id)]])
      );
    } else {
      total = await Broker.countDocuments(query);
      brokers = await Broker.find(query).sort(sortOptions).skip(skip).limit(limit);
      const brokerStatusMap = Object.fromEntries(
        brokers.map((broker) => [String(broker._id), broker.status])
      );
      summaryMap = await computeBrokersVehicleSummary(
        brokers.map((broker) => broker._id),
        brokerStatusMap
      );
    }

    const formattedBrokers = brokers.map((broker) =>
      formatBrokerResponse(broker, summaryMap[String(broker._id)])
    );

    return res.status(200).json({
      success: true,
      data: {
        brokers: formattedBrokers,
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
 * GET /api/v1/brokers/stats
 * Dashboard overview counts (archived brokers excluded)
 * Inactive brokers stay counted in totalBrokers, but are excluded from availableVehicles
 */
const getBrokerStats = async (req, res, next) => {
  try {
    const totalBrokers = await Broker.countDocuments({ isArchived: false });
    const activeBrokers = await Broker.countDocuments({ isArchived: false, status: 'active' });

    // Active vehicles belonging ONLY to active, non-archived brokers
    const activeBrokerIds = await Broker.find({
      isArchived: false,
      status: 'active',
    }).distinct('_id');

    const vehicleAgg = await Vehicle.aggregate([
      {
        $match: {
          broker: { $in: activeBrokerIds },
          isActive: true,
        },
      },
      {
        $group: {
          _id: null,
          totalAvailable: { $sum: '$availableQuantity' },
        },
      },
    ]);

    const availableVehicles = vehicleAgg.length > 0 ? vehicleAgg[0].totalAvailable : 0;

    // Count distinct active corridors across active, non-archived brokers
    const activeBrokersWithRoutes = await Broker.find({
      isArchived: false,
      status: 'active',
    }).select('routes');
    const distinctRoutes = new Set();
    activeBrokersWithRoutes.forEach((b) => {
      if (Array.isArray(b.routes)) {
        b.routes.forEach((r) => {
          if (r.from && r.to) {
            distinctRoutes.add(`${r.from.trim().toLowerCase()}→${r.to.trim().toLowerCase()}`);
          }
        });
      }
    });

    return res.status(200).json({
      success: true,
      data: {
        totalBrokers,
        activeBrokers,
        availableVehicles,
        activeRoutesCount: distinctRoutes.size,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/brokers/route-stats
 * Count of distinct active corridors across active, non-archived brokers
 */
const getBrokerRouteStats = async (req, res, next) => {
  try {
    const activeBrokers = await Broker.find({
      isArchived: false,
      status: 'active',
    }).select('routes');

    const distinctRoutes = new Set();
    activeBrokers.forEach((b) => {
      if (Array.isArray(b.routes)) {
        b.routes.forEach((r) => {
          if (r.from && r.to) {
            distinctRoutes.add(`${r.from.trim().toLowerCase()}→${r.to.trim().toLowerCase()}`);
          }
        });
      }
    });

    return res.status(200).json({
      success: true,
      data: {
        activeRoutesCount: distinctRoutes.size,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/brokers/:id
 * Full Broker 360 data: broker + vehicles list + computed vehicle summary
 */
const getBrokerById = async (req, res, next) => {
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

    // Fetch all vehicles linked to this broker
    const vehicles = await Vehicle.find({ broker: broker._id }).lean();

    // Compute summary
    const summaryMap = await computeBrokersVehicleSummary([broker._id], {
      [String(broker._id)]: broker.status,
    });

    return res.status(200).json({
      success: true,
      data: {
        broker: formatBrokerResponse(broker),
        vehicles,
        summary: summaryMap[String(broker._id)],
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/brokers
 * Create a new broker
 */
const createBroker = async (req, res, next) => {
  try {
    if (req.employee && req.body?.status !== undefined) {
      return res.status(403).json({
        success: false,
        error: { message: 'Employees cannot set broker status during creation.', statusCode: 403 },
      });
    }
    const validation = validateBrokerInput(req.body, false);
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

    // Check unique mobile conflict against both active and archived
    const existingMobile = await Broker.findOne({ mobile: sanitized.mobile });
    if (existingMobile) {
      if (existingMobile.isArchived) {
        return res.status(409).json({
          success: false,
          error: {
            message: `A broker with this mobile number already exists in the archive (Broker ID: ${existingMobile._id}) and can be restored.`,
            statusCode: 409,
            details: { archivedBrokerId: existingMobile._id },
          },
        });
      }
      return res.status(409).json({
        success: false,
        error: {
          message: 'A broker with this mobile number already exists.',
          statusCode: 409,
        },
      });
    }

    // Check unique GSTIN conflict if provided
    if (sanitized.gstin) {
      const existingGstin = await Broker.findOne({ gstin: sanitized.gstin });
      if (existingGstin) {
        if (existingGstin.isArchived) {
          return res.status(409).json({
            success: false,
            error: {
              message: `A broker with this GSTIN already exists in the archive (Broker ID: ${existingGstin._id}) and can be restored.`,
              statusCode: 409,
              details: { archivedBrokerId: existingGstin._id },
            },
          });
        }
        return res.status(409).json({
          success: false,
          error: {
            message: 'A broker with this GSTIN already exists.',
            statusCode: 409,
          },
        });
      }
    }

    sanitized.isArchived = false;
    sanitized.archivedAt = null;
    sanitized.archivedBy = null;

    const newBroker = await Broker.create(sanitized);

    return res.status(201).json({
      success: true,
      message: 'Broker created successfully',
      data: formatBrokerResponse(newBroker),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/brokers/:id
 * Update an existing broker (cannot alter archive status here)
 */
const updateBroker = async (req, res, next) => {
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

    if (broker.isArchived) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Cannot update an archived broker. Please restore it first.',
          statusCode: 400,
        },
      });
    }

    // Check if client is trying to touch archive fields via PUT
    if (
      req.body.isArchived !== undefined ||
      req.body.archivedAt !== undefined ||
      req.body.archivedBy !== undefined
    ) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Archive status cannot be modified via PUT. Use archive/restore endpoints.',
          statusCode: 400,
        },
      });
    }

    const validation = validateBrokerInput(req.body, true);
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

    // Check mobile conflict with other brokers
    if (sanitized.mobile && sanitized.mobile !== broker.mobile) {
      const otherMobile = await Broker.findOne({
        _id: { $ne: broker._id },
        mobile: sanitized.mobile,
      });
      if (otherMobile) {
        if (otherMobile.isArchived) {
          return res.status(409).json({
            success: false,
            error: {
              message: `A broker with this mobile number already exists in the archive (Broker ID: ${otherMobile._id}) and can be restored.`,
              statusCode: 409,
              details: { archivedBrokerId: otherMobile._id },
            },
          });
        }
        return res.status(409).json({
          success: false,
          error: {
            message: 'A broker with this mobile number already exists.',
            statusCode: 409,
          },
        });
      }
    }

    // Check GSTIN conflict with other brokers
    if (sanitized.gstin && sanitized.gstin !== broker.gstin) {
      const otherGstin = await Broker.findOne({
        _id: { $ne: broker._id },
        gstin: sanitized.gstin,
      });
      if (otherGstin) {
        if (otherGstin.isArchived) {
          return res.status(409).json({
            success: false,
            error: {
              message: `A broker with this GSTIN already exists in the archive (Broker ID: ${otherGstin._id}) and can be restored.`,
              statusCode: 409,
              details: { archivedBrokerId: otherGstin._id },
            },
          });
        }
        return res.status(409).json({
          success: false,
          error: {
            message: 'A broker with this GSTIN already exists.',
            statusCode: 409,
          },
        });
      }
    }

    // Reconcile vehicle routes if broker routes were modified
    let affectedVehicles = [];
    if (sanitized.routes !== undefined) {
      const newRouteKeys = new Set(
        sanitized.routes.map(
          (r) => `${r.from.trim().toLowerCase()}->${r.to.trim().toLowerCase()}`
        )
      );

      const specificVehicles = await Vehicle.find({
        broker: broker._id,
        servesAllRoutes: false,
      });

      for (const veh of specificVehicles) {
        if (!Array.isArray(veh.routes) || veh.routes.length === 0) continue;
        const initialCount = veh.routes.length;
        const remainingRoutes = veh.routes.filter((r) =>
          newRouteKeys.has(`${r.from.trim().toLowerCase()}->${r.to.trim().toLowerCase()}`)
        );

        if (remainingRoutes.length !== initialCount) {
          veh.routes = remainingRoutes;
          await veh.save();

          affectedVehicles.push({
            vehicleId: veh._id,
            vehicleType: veh.vehicleType,
            remainingRoutesCount: remainingRoutes.length,
            orphaned: remainingRoutes.length === 0,
            message:
              remainingRoutes.length === 0
                ? `Vehicle ${veh._id} (${veh.vehicleType}) has no remaining routes and is flagged for review.`
                : `Vehicle ${veh._id} routes updated due to removed broker corridor.`,
          });
        }
      }
    }

    // Apply updates
    Object.assign(broker, sanitized);
    await broker.save();

    const responsePayload = {
      success: true,
      message: 'Broker updated successfully',
      data: formatBrokerResponse(broker),
    };

    if (affectedVehicles.length > 0) {
      responsePayload.warnings = affectedVehicles;
    }

    return res.status(200).json(responsePayload);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/brokers/:id/status
 * Activate or deactivate broker
 */
const updateBrokerStatus = async (req, res, next) => {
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

    const { status } = req.body;
    if (!status || !['active', 'inactive'].includes(String(status).toLowerCase())) {
      return res.status(400).json({
        success: false,
        error: {
          message: "Status must be either 'active' or 'inactive'",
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

    if (broker.isArchived) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Cannot change status of an archived broker. Please restore it first.',
          statusCode: 400,
        },
      });
    }

    broker.status = String(status).toLowerCase();
    await broker.save();

    return res.status(200).json({
      success: true,
      message: `Broker status updated to ${broker.status}`,
      data: formatBrokerResponse(broker),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/v1/brokers/:id
 * ARCHIVE ONLY (soft delete): sets isArchived=true, archivedAt, archivedBy.
 * Idempotent. Does NOT remove the document or delete vehicles.
 */
const archiveBroker = async (req, res, next) => {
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

    if (!broker.isArchived) {
      broker.isArchived = true;
      broker.archivedAt = new Date();
      broker.archivedBy = req.admin?.id || null;
      await broker.save();
    }

    return res.status(200).json({
      success: true,
      message: 'Broker archived successfully',
      data: formatBrokerResponse(broker),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/brokers/:id/restore
 * Restore broker from archive
 */
const restoreBroker = async (req, res, next) => {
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

    if (!broker.isArchived) {
      return res.status(200).json({
        success: true,
        message: 'Broker is already active (not archived)',
        data: formatBrokerResponse(broker),
      });
    }

    // Check if unarchiving conflicts with an existing active broker's mobile
    const conflictMobile = await Broker.findOne({
      _id: { $ne: broker._id },
      mobile: broker.mobile,
      isArchived: false,
    });
    if (conflictMobile) {
      return res.status(409).json({
        success: false,
        error: {
          message: `Cannot restore: an active broker already exists with mobile number ${broker.mobile}.`,
          statusCode: 409,
        },
      });
    }

    // Check GSTIN conflict if present
    if (broker.gstin) {
      const conflictGstin = await Broker.findOne({
        _id: { $ne: broker._id },
        gstin: broker.gstin,
        isArchived: false,
      });
      if (conflictGstin) {
        return res.status(409).json({
          success: false,
          error: {
            message: `Cannot restore: an active broker already exists with GSTIN ${broker.gstin}.`,
            statusCode: 409,
          },
        });
      }
    }

    broker.isArchived = false;
    broker.archivedAt = null;
    broker.archivedBy = null;
    await broker.save();

    return res.status(200).json({
      success: true,
      message: 'Broker restored successfully',
      data: formatBrokerResponse(broker),
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getBrokers,
  getBrokerStats,
  getBrokerRouteStats,
  getBrokerById,
  createBroker,
  updateBroker,
  updateBrokerStatus,
  archiveBroker,
  restoreBroker,
};

