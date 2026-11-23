const mongoose = require('mongoose');
const { Broker, Vehicle } = require('../models');

/**
 * Escapes regex special characters
 */
const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * GET /api/v1/routes/search
 * Match available fleet by route corridor (broker service capability),
 * required quantity, weight capacity, vehicle type, and date.
 */
const searchRoutes = async (req, res, next) => {
  try {
    const rawFrom = req.query.from || req.query.from_city || '';
    const rawTo = req.query.to || req.query.to_city || '';
    const fromCity = typeof rawFrom === 'string' ? rawFrom.trim() : '';
    const toCity = typeof rawTo === 'string' ? rawTo.trim() : '';

    const reqQty = Math.max(1, parseInt(req.query.required_quantity || req.query.quantity, 10) || 1);
    const minWeight = req.query.weight || req.query.minCapacity ? Number(req.query.weight || req.query.minCapacity) : null;
    const vehicleType = req.query.vehicle_type || req.query.vehicleType;
    const requiredDate = req.query.required_date || req.query.date;
    const strictQuantity = req.query.strictQuantity === 'true';

    // ── 1. Find Qualified Active Brokers by Route Corridors ──
    const brokerQuery = {
      isArchived: false,
      status: 'active',
    };

    if (fromCity && toCity) {
      brokerQuery.routes = {
        $elemMatch: {
          from: new RegExp(`^${escapeRegex(fromCity)}$`, 'i'),
          to: new RegExp(`^${escapeRegex(toCity)}$`, 'i'),
        },
      };
    } else if (fromCity) {
      brokerQuery['routes.from'] = new RegExp(`^${escapeRegex(fromCity)}$`, 'i');
    } else if (toCity) {
      brokerQuery['routes.to'] = new RegExp(`^${escapeRegex(toCity)}$`, 'i');
    }

    const matchedBrokers = await Broker.find(brokerQuery)
      .select('_id name companyName contactPerson mobile city state routes')
      .lean();

    if (matchedBrokers.length === 0) {
      return res.status(200).json({
        success: true,
        data: {
          results: [],
          totalMatched: 0,
          routeBrokerCount: 0,
          routeBrokersWithoutVehicles: 0,
          criteria: {
            fromCity: fromCity || null,
            toCity: toCity || null,
            requiredQuantity: reqQty,
            minWeight: !isNaN(minWeight) ? minWeight : null,
            vehicleType: vehicleType && vehicleType !== 'All' ? vehicleType : null,
            requiredDate: requiredDate || null,
          },
        },
      });
    }

    const brokerMap = new Map();
    matchedBrokers.forEach((b) => brokerMap.set(String(b._id), b));
    const matchedBrokerIds = Array.from(brokerMap.keys());

    // ── 2. Find Available Vehicles for these Brokers ──
    const vehicleQuery = {
      broker: { $in: matchedBrokerIds },
      isActive: true,
      availableQuantity: strictQuantity ? { $gte: reqQty } : { $gt: 0 },
    };

    if (vehicleType && vehicleType !== 'All') {
      vehicleQuery.vehicleType = new RegExp(`^${escapeRegex(vehicleType.trim())}$`, 'i');
    }

    if (minWeight !== null && !isNaN(minWeight) && minWeight > 0) {
      vehicleQuery.capacityTons = { $gte: minWeight };
    }

    if (requiredDate) {
      const parsedDate = new Date(requiredDate);
      if (!isNaN(parsedDate.getTime())) {
        vehicleQuery.$or = [
          { availableDate: { $lte: parsedDate } },
          { availableDate: null },
        ];
      }
    }

    const vehicles = await Vehicle.find(vehicleQuery)
      .sort({ capacityTons: -1, availableQuantity: -1, createdAt: -1 })
      .lean();

    // ── 3. Filter to vehicles that actually serve the searched corridor ──
    const routeServingVehicles = vehicles.filter((v) => {
      // If servesAllRoutes is true or not explicitly false, vehicle serves every corridor of its broker
      if (v.servesAllRoutes !== false) return true;

      // When servesAllRoutes is false, vehicle MUST explicitly list this corridor
      if (!Array.isArray(v.routes) || v.routes.length === 0) return false;

      if (fromCity && toCity) {
        return v.routes.some(
          (r) =>
            r.from.toLowerCase() === fromCity.toLowerCase() &&
            r.to.toLowerCase() === toCity.toLowerCase()
        );
      }
      if (fromCity) {
        return v.routes.some((r) => r.from.toLowerCase() === fromCity.toLowerCase());
      }
      if (toCity) {
        return v.routes.some((r) => r.to.toLowerCase() === toCity.toLowerCase());
      }
      return true;
    });

    // Compute matching vehicles and availability per broker
    const brokerMatchingVehiclesMap = new Map();
    for (const v of routeServingVehicles) {
      const bId = String(v.broker);
      if (!brokerMatchingVehiclesMap.has(bId)) {
        brokerMatchingVehiclesMap.set(bId, []);
      }
      brokerMatchingVehiclesMap.get(bId).push({
        id: v._id,
        vehicleType: v.vehicleType,
        capacityTons: v.capacityTons,
        availableQuantity: v.availableQuantity,
        totalQuantity: v.totalQuantity,
        availabilityStatus: v.availabilityStatus,
        servesAllRoutes: v.servesAllRoutes !== false,
        routes: v.routes || [],
      });
    }

    // ── 4. Score and Format Search Results ──
    const formattedResults = routeServingVehicles.map((v) => {
      const bId = String(v.broker);
      const broker = brokerMap.get(bId);
      const brokerRoutes = Array.isArray(broker?.routes) ? broker.routes : [];
      const matchingVehicles = brokerMatchingVehiclesMap.get(bId) || [];
      const totalMatchingAvail = matchingVehicles.reduce(
        (sum, item) => sum + (Number(item.availableQuantity) || 0),
        0
      );

      // Find best matched route from broker's corridors
      let matchedRoute = null;
      let isExactRouteMatch = false;

      if (fromCity && toCity) {
        const found = brokerRoutes.find(
          (r) =>
            r.from.toLowerCase() === fromCity.toLowerCase() &&
            r.to.toLowerCase() === toCity.toLowerCase()
        );
        if (found) {
          matchedRoute = `${found.from} → ${found.to}`;
          isExactRouteMatch = true;
        }
      } else if (fromCity) {
        const found = brokerRoutes.find((r) => r.from.toLowerCase() === fromCity.toLowerCase());
        if (found) {
          matchedRoute = `${found.from} → ${found.to}`;
          isExactRouteMatch = true;
        }
      } else if (toCity) {
        const found = brokerRoutes.find((r) => r.to.toLowerCase() === toCity.toLowerCase());
        if (found) {
          matchedRoute = `${found.from} → ${found.to}`;
          isExactRouteMatch = true;
        }
      }

      if (!matchedRoute && brokerRoutes.length > 0) {
        matchedRoute = `${brokerRoutes[0].from} → ${brokerRoutes[0].to}`;
      }

      const isExactTypeMatch =
        !vehicleType ||
        vehicleType === 'All' ||
        v.vehicleType.toLowerCase() === vehicleType.toLowerCase();

      const isQuantitySufficient = v.availableQuantity >= reqQty;
      const isBrokerQuantitySufficient = totalMatchingAvail >= reqQty;
      // Quantity is evaluated across all qualifying vehicles for this broker,
      // matching the per-route summary and allowing a requirement to span records.
      const isExactMatch = isExactRouteMatch && isExactTypeMatch && isBrokerQuantitySufficient;

      const perRouteSummary = {
        route: matchedRoute || 'General Service',
        requiredQuantity: reqQty,
        matchingAvailable: totalMatchingAvail,
        sufficiencyStatus:
          totalMatchingAvail >= reqQty
            ? 'Available'
            : totalMatchingAvail > 0
            ? `${totalMatchingAvail} of ${reqQty} needed`
            : 'Unavailable',
      };

      return {
        id: v._id,
        _id: v._id,
        broker_id: broker?._id,
        company_name: broker?.companyName || '',
        contact_person: broker?.contactPerson || broker?.name || '',
        broker_mobile: broker?.mobile || '',
        broker_city: broker?.city || '',
        broker_state: broker?.state || '',
        broker_routes: brokerRoutes,
        matched_route: matchedRoute || 'General Service',
        from_location: fromCity || (brokerRoutes[0]?.from || ''),
        to_location: toCity || (brokerRoutes[0]?.to || ''),
        vehicle_type: v.vehicleType,
        weight_capacity: v.capacityTons,
        quantity: v.totalQuantity,
        available_quantity: v.availableQuantity,
        available_date: v.availableDate || null,
        notes: v.notes || '',
        status: v.availabilityStatus || 'Available',
        servesAllRoutes: v.servesAllRoutes !== false,
        routes: v.routes || [],
        matchingVehicles,
        matching_vehicles: matchingVehicles,
        perRouteSummary,
        per_route_summary: perRouteSummary,
        // Match quality indicators
        isExactMatch,
        isExactRouteMatch,
        isExactTypeMatch,
        isQuantitySufficient,
        isBrokerQuantitySufficient,
        required_quantity: reqQty,
      };
    });

    // Keep route-qualified brokers visible even when their fleet has no vehicle
    // matching the current search. The UI labels these separately so they are
    // never mistaken for available vehicles.
    const brokersWithVehicleMatches = new Set(routeServingVehicles.map((v) => String(v.broker)));
    const brokersWithoutVehicles = matchedBrokers.filter(
      (broker) => !brokersWithVehicleMatches.has(String(broker._id))
    );
    const brokerOnlyResults = brokersWithoutVehicles.map((broker) => {
      const matchedRoute = broker.routes.find((route) => {
        if (fromCity && toCity) {
          return route.from.toLowerCase() === fromCity.toLowerCase() && route.to.toLowerCase() === toCity.toLowerCase();
        }
        if (fromCity) return route.from.toLowerCase() === fromCity.toLowerCase();
        if (toCity) return route.to.toLowerCase() === toCity.toLowerCase();
        return false;
      }) || broker.routes[0];

      return {
        id: `broker-${broker._id}`,
        _id: `broker-${broker._id}`,
        broker_id: broker._id,
        company_name: broker.companyName || '',
        contact_person: broker.contactPerson || broker.name || '',
        broker_mobile: broker.mobile || '',
        broker_city: broker.city || '',
        broker_state: broker.state || '',
        broker_routes: broker.routes,
        matched_route: matchedRoute ? `${matchedRoute.from} → ${matchedRoute.to}` : 'General Service',
        from_location: fromCity || matchedRoute?.from || '',
        to_location: toCity || matchedRoute?.to || '',
        vehicle_type: 'No matching vehicles',
        weight_capacity: null,
        quantity: 0,
        available_quantity: 0,
        available_date: null,
        notes: '',
        status: 'Unavailable',
        servesAllRoutes: false,
        routes: [],
        matchingVehicles: [],
        matching_vehicles: [],
        perRouteSummary: {
          route: matchedRoute ? `${matchedRoute.from} → ${matchedRoute.to}` : 'General Service',
          requiredQuantity: reqQty,
          matchingAvailable: 0,
          sufficiencyStatus: 'No matching vehicles listed',
        },
        per_route_summary: {
          route: matchedRoute ? `${matchedRoute.from} → ${matchedRoute.to}` : 'General Service',
          requiredQuantity: reqQty,
          matchingAvailable: 0,
          sufficiencyStatus: 'No matching vehicles listed',
        },
        isBrokerOnly: true,
        isExactMatch: false,
        isExactRouteMatch: true,
        isExactTypeMatch: false,
        isQuantitySufficient: false,
        isBrokerQuantitySufficient: false,
        required_quantity: reqQty,
      };
    });

    // Sort: Exact matches first, then sufficient quantity, then available quantity descending
    formattedResults.sort((a, b) => {
      if (a.isExactMatch !== b.isExactMatch) return a.isExactMatch ? -1 : 1;
      if (a.isExactRouteMatch !== b.isExactRouteMatch) return a.isExactRouteMatch ? -1 : 1;
      if (a.isQuantitySufficient !== b.isQuantitySufficient) return a.isQuantitySufficient ? -1 : 1;
      return b.available_quantity - a.available_quantity;
    });

    return res.status(200).json({
      success: true,
      data: {
      results: [...formattedResults, ...brokerOnlyResults],
        totalMatched: formattedResults.length,
      routeBrokerCount: matchedBrokers.length,
      routeBrokersWithoutVehicles: brokerOnlyResults.length,
        criteria: {
          fromCity: fromCity || null,
          toCity: toCity || null,
          requiredQuantity: reqQty,
          minWeight: !isNaN(minWeight) ? minWeight : null,
          vehicleType: vehicleType && vehicleType !== 'All' ? vehicleType : null,
          requiredDate: requiredDate || null,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  searchRoutes,
};

