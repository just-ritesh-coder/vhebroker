const mongoose = require('mongoose');
const { Broker, Vehicle, Load, EmployeeBrokerUpdateQuota } = require('../models');
const { validateBrokerInput } = require('../validators/brokerValidator');
const {
  computeBrokersVehicleSummary,
  formatBrokerResponse,
} = require('../utils/brokerSummary');
const { runEmployeeBrokerUpdate, getEmployeeBrokerUpdatesRemaining } = require('../services/employeeBrokerUpdates');

/**
 * Escapes special characters for safe regular expression queries
 */
const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function preserveRouteCapabilities(routes, existingRoutes = []) {
  return routes.flatMap((route) => {
    if (route.vehicleType !== undefined || route.capacity !== undefined || route.capacityUnit !== undefined || route.containerDetails !== undefined) return [route];
    const matching = existingRoutes.filter((existing) =>
      existing.from?.trim().toLowerCase() === route.from.toLowerCase() &&
      existing.to?.trim().toLowerCase() === route.to.toLowerCase() &&
      (existing.vehicleType !== undefined || existing.capacity !== undefined || existing.capacityUnit !== undefined || existing.containerDetails !== undefined)
    );
    if (!matching.length) return [route];
    // Older clients only send From/To. Keep every existing route capability
    // for that corridor instead of erasing it during a legacy Broker edit.
    return matching.map((existing) => ({
      ...route,
      ...(existing.vehicleType !== undefined ? { vehicleType: existing.vehicleType } : {}),
      ...(existing.capacity !== undefined ? { capacity: existing.capacity } : {}),
      ...(existing.capacityUnit !== undefined ? { capacityUnit: existing.capacityUnit } : {}),
      ...(existing.containerDetails !== undefined ? { containerDetails: existing.containerDetails } : {}),
    }));
  });
}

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
      query['vehicleCapabilities.vehicleType'] = new RegExp(`^${escapeRegex(req.query.vehicleType.trim())}$`, 'i');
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

    let brokers;
    let total;
    let summaryMap;
    total = await Broker.countDocuments(query);
    brokers = await Broker.find(query).sort(sortOptions).skip(skip).limit(limit);
    summaryMap = await computeBrokersVehicleSummary(brokers.map((broker) => broker._id));

    const formattedBrokers = brokers.map((broker) =>
      formatBrokerResponse(broker, summaryMap[String(broker._id)])
    );
    if (req.employee?.canManageBrokers === true && formattedBrokers.length) {
      const quotas = await EmployeeBrokerUpdateQuota.find({
        employee: req.employee._id,
        broker: { $in: formattedBrokers.map((broker) => broker.id || broker._id) },
      }).lean();
      const quotaMap = new Map(quotas.map((quota) => [String(quota.broker), quota.used]));
      formattedBrokers.forEach((broker) => {
        broker.employeeUpdatesRemaining = 3 - Math.min(3, quotaMap.get(String(broker.id || broker._id)) || 0);
      });
    }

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

    const employeeUpdatesRemaining = req.employee?.canManageBrokers === true
      ? await getEmployeeBrokerUpdatesRemaining(req.employee._id, broker._id)
      : undefined;
    return res.status(200).json({
      success: true,
      data: {
        broker: formatBrokerResponse(broker),
        vehicles,
        summary: summaryMap[String(broker._id)],
        ...(employeeUpdatesRemaining !== undefined ? { employeeUpdatesRemaining } : {}),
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

    if (req.employee && req.body?.status !== undefined) {
      return res.status(403).json({ success: false, error: { message: 'Employees must use the Broker status action to activate or deactivate a Broker.', statusCode: 403 } });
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

    if (sanitized.routes !== undefined) {
      sanitized.routes = preserveRouteCapabilities(sanitized.routes, broker.routes || []);
    }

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

    let affectedVehicles = [];
    const { result: updatedBroker, updatesRemaining } = await runEmployeeBrokerUpdate({
      employeeId: req.employee?._id,
      brokerId: broker._id,
      brokerNameSnapshot: broker.companyName || broker.name || '',
      action: 'broker_edit',
      mutate: async (session) => {
        affectedVehicles = [];
        if (sanitized.routes !== undefined) {
          const newRouteKeys = new Set(sanitized.routes.map((r) => `${r.from.trim().toLowerCase()}->${r.to.trim().toLowerCase()}`));
          let vehicleQuery = Vehicle.find({ broker: broker._id, servesAllRoutes: false });
          if (session) vehicleQuery = vehicleQuery.session(session);
          const specificVehicles = await vehicleQuery;
          for (const veh of specificVehicles) {
            if (!Array.isArray(veh.routes) || veh.routes.length === 0) continue;
            const initialCount = veh.routes.length;
            const remainingRoutes = veh.routes.filter((r) => newRouteKeys.has(`${r.from.trim().toLowerCase()}->${r.to.trim().toLowerCase()}`));
            if (remainingRoutes.length !== initialCount) {
              veh.routes = remainingRoutes;
              await veh.save(session ? { session } : undefined);
              affectedVehicles.push({
                vehicleId: veh._id,
                vehicleType: veh.vehicleType,
                remainingRoutesCount: remainingRoutes.length,
                orphaned: remainingRoutes.length === 0,
                message: remainingRoutes.length === 0
                  ? `Vehicle ${veh._id} (${veh.vehicleType}) has no remaining routes and is flagged for review.`
                  : `Vehicle ${veh._id} routes updated due to removed broker corridor.`,
              });
            }
          }
        }
        Object.assign(broker, sanitized);
        await broker.save(session ? { session } : undefined);
        return broker;
      },
    });

    const responsePayload = {
      success: true,
      message: 'Broker updated successfully',
      data: formatBrokerResponse(updatedBroker),
      ...(updatesRemaining !== null ? { updatesRemaining } : {}),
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

    const { result: updatedBroker, updatesRemaining } = await runEmployeeBrokerUpdate({
      employeeId: req.employee?._id,
      brokerId: broker._id,
      brokerNameSnapshot: broker.companyName || broker.name || '',
      action: String(status).toLowerCase() === 'active' ? 'activate' : 'deactivate',
      mutate: async (session) => {
        broker.status = String(status).toLowerCase();
        await broker.save(session ? { session } : undefined);
        return broker;
      },
    });

    return res.status(200).json({
      success: true,
      message: `Broker status updated to ${updatedBroker.status}`,
      data: formatBrokerResponse(updatedBroker),
      ...(updatesRemaining !== null ? { updatesRemaining } : {}),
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

/**
 * DELETE /api/v1/brokers/:id/permanent
 * Permanently remove a Broker. Linked business history is retained. An
 * explicit force=true request also removes only Vehicle configuration owned
 * by this Broker.
 */
const permanentlyDeleteBroker = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, error: { message: 'Invalid broker ID format', statusCode: 400 } });
    }

    const broker = await Broker.findById(id);
    if (!broker) return res.status(404).json({ success: false, error: { message: 'Broker not found', statusCode: 404 } });

    const force = req.query?.force === 'true';
    if (!force) {
      // Count a Load once even if both its live and snapshot Broker references exist.
      const [vehicles, loads] = await Promise.all([
        Vehicle.countDocuments({ broker: broker._id }),
        Load.countDocuments({ $or: [{ broker: broker._id }, { 'brokerSnapshot.broker': broker._id }] }),
      ]);
      const dependencies = [
        ...(loads ? [{ type: 'Loads / LRs', count: loads }] : []),
        ...(vehicles ? [{ type: 'Vehicle capability records', count: vehicles }] : []),
      ];
      if (dependencies.length) {
        return res.status(409).json({
          success: false,
          error: {
            message: 'Cannot permanently delete this Broker because linked business records exist. Archive it instead.',
            statusCode: 409,
            details: { dependencies },
          },
        });
      }
    } else {
      // Vehicle docs are Broker-owned operational configuration. Delete only
      // records with this Broker ID; Loads and their stored references remain.
      await Vehicle.deleteMany({ broker: broker._id });
    }

    // These writes are intentionally sequential: this project has no existing
    // transaction abstraction. If the Broker write fails after Vehicle cleanup,
    // the Broker remains retryable and the error explains the partial cleanup.
    let deleted;
    try {
      deleted = await Broker.findOneAndDelete({ _id: broker._id });
    } catch (deleteError) {
      if (force) {
        return res.status(500).json({
          success: false,
          error: {
            message: 'Broker deletion failed after its Vehicle capability records were removed. The Broker remains; retry permanent deletion.',
            statusCode: 500,
          },
        });
      }
      throw deleteError;
    }
    if (!deleted) return res.status(404).json({ success: false, error: { message: 'Broker not found', statusCode: 404 } });
    return res.status(200).json({ success: true, message: 'Broker permanently deleted' });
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
  permanentlyDeleteBroker,
};

