function normalizeLocation(value) {
  const [city = '', ...regionParts] = String(value || '').split(',');
  return {
    city: city.trim().replace(/\s+/g, ' ').toLowerCase(),
    region: regionParts.join(',').trim().replace(/\s+/g, ' ').toLowerCase(),
  };
}

function locationsCompatible(left, right) {
  const a = normalizeLocation(left);
  const b = normalizeLocation(right);
  return Boolean(a.city && b.city && a.city === b.city && (!a.region || !b.region || a.region === b.region));
}

function cityPattern(value) {
  const { city } = normalizeLocation(value);
  const escaped = city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`^${escaped}(?:\\s*,\\s*[^,]+)?$`, 'i');
}

function parseCapacity(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (/^any$/i.test(text)) return { kind: 'any' };
  let match = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(text);
  if (match) {
    const low = Number(match[1]); const high = Number(match[2]);
    return low <= high ? { kind: 'range', low, high } : null;
  }
  match = /^up\s+to\s+(\d+(?:\.\d+)?)$/i.exec(text);
  if (match) return { kind: 'max', high: Number(match[1]) };
  match = /^(\d+(?:\.\d+)?)\s*\+$/.exec(text);
  if (match) return { kind: 'min', low: Number(match[1]) };
  match = /^(\d+(?:\.\d+)?)$/.exec(text);
  if (match) return { kind: 'exact', high: Number(match[1]) };
  return null;
}

function capacityStatus(capacity, unit, requested, requestedUnit) {
  if (!(Number.isFinite(requested) && requested > 0)) return 'notRequested';
  const parsed = parseCapacity(capacity);
  if (!parsed) return 'verify';
  if (parsed.kind === 'any') return 'compatible';

  const brokerUnit = String(unit || '').trim();
  const requiredUnit = String(requestedUnit || 'MT').trim();
  let requestedInBrokerUnit;
  if (brokerUnit === requiredUnit) requestedInBrokerUnit = requested;
  else if (brokerUnit === 'MT' && requiredUnit === 'KG') requestedInBrokerUnit = requested / 1000;
  else if (brokerUnit === 'KG' && requiredUnit === 'MT') requestedInBrokerUnit = requested * 1000;
  else return 'verify'; // Ton semantics are not converted against MT/KG.
  const high = parsed.kind === 'min' ? Infinity : parsed.high;
  return requestedInBrokerUnit <= high ? 'compatible' : 'incompatible';
}

function hasRouteCapability(route) {
  return route?.vehicleType !== undefined || route?.capacity !== undefined || route?.capacityUnit !== undefined || route?.containerDetails !== undefined;
}

function buildCandidates(broker, matchedRoutes) {
  const routeCapabilities = matchedRoutes.filter(hasRouteCapability);
  if (routeCapabilities.length) {
    return { source: 'route', candidates: routeCapabilities.map((route) => ({
      vehicleType: route.vehicleType || null,
      capacity: route.capacity ?? null,
      capacityUnit: route.capacityUnit || null,
      containerDetails: typeof route.containerDetails === 'string' && route.vehicleType?.toLowerCase() === 'container' ? route.containerDetails.trim() || null : null,
    })) };
  }

  // A Broker that already has route-wise data is not a legacy-only record.
  // Do not let its global legacy capability claim spill onto an unconfigured route.
  if ((broker.routes || []).some(hasRouteCapability)) {
    return { source: 'unverified', candidates: [{ vehicleType: null, capacity: null, capacityUnit: null }] };
  }

  const legacyCapabilities = Array.isArray(broker.vehicleCapabilities) ? broker.vehicleCapabilities : [];
  if (legacyCapabilities.length) {
    return { source: 'legacy', candidates: legacyCapabilities.map((capability) => ({
      vehicleType: capability.vehicleType || null,
      capacity: capability.capacityTons == null ? null : String(capability.capacityTons),
      // The legacy schema validates capacityTons explicitly in MT.
      capacityUnit: capability.capacityTons == null ? null : 'MT',
    })) };
  }

  const legacyTypes = Array.isArray(broker.vehicleTypes) ? broker.vehicleTypes : [];
  if (legacyTypes.length) {
    return { source: 'legacy', candidates: legacyTypes.map((vehicleType) => ({ vehicleType, capacity: null, capacityUnit: null })) };
  }

  return { source: 'unverified', candidates: [{ vehicleType: null, capacity: null, capacityUnit: null }] };
}

function matchBrokerToRouteEnquiry(broker, query) {
  const matchedRoutes = (broker.routes || []).filter((route) =>
    locationsCompatible(route.from, query.from) && locationsCompatible(route.to, query.to));
  if (!matchedRoutes.length) return null;

  const { source, candidates } = buildCandidates(broker, matchedRoutes);
  const requestedVehicle = String(query.vehicleType || '').trim();
  const hasVehicleFilter = requestedVehicle && requestedVehicle.toLowerCase() !== 'all';
  let selected;
  let vehicleStatus;
  if (hasVehicleFilter) {
    selected = candidates.filter((capability) => capability.vehicleType &&
      capability.vehicleType.trim().toLowerCase() === requestedVehicle.toLowerCase());
    if (selected.length) vehicleStatus = 'matched';
    else if (source === 'unverified') {
      selected = candidates;
      vehicleStatus = 'verify';
    } else {
      return null;
    }
  } else {
    selected = candidates;
    vehicleStatus = 'notRequested';
  }

  const requestCapacity = Number(query.minCapacity);
  const hasCapacityFilter = Number.isFinite(requestCapacity) && requestCapacity > 0;
  const evaluated = selected.map((capability) => ({
    ...capability,
    vehicleStatus: capability.vehicleType ? (hasVehicleFilter ? 'matched' : 'notRequested') : hasVehicleFilter ? 'verify' : 'notRequested',
    capacityStatus: hasCapacityFilter
      ? capacityStatus(capability.capacity, capability.capacityUnit, requestCapacity, query.capacityUnit)
      : 'notRequested',
  }));
  const relevant = evaluated.filter((capability) => capability.capacityStatus !== 'incompatible');
  if (!relevant.length) return null;
  if (relevant.some((capability) => capability.vehicleStatus === 'verify')) vehicleStatus = 'verify';

  const matchingRoutes = matchedRoutes.map(({ from, to }) => ({ from, to }));
  const capacityStatusSummary = !hasCapacityFilter ? 'notRequested'
    : relevant.every((capability) => capability.capacityStatus === 'compatible') ? 'compatible' : 'verify';

  return {
    matchedRoute: matchingRoutes[0],
    matchedRoutes,
    matchingCapabilities: relevant.map(({ vehicleType, capacity, capacityUnit, containerDetails, vehicleStatus: capabilityVehicleStatus, capacityStatus: capabilityCapacityStatus }) => ({
      vehicleType, capacity, capacityUnit, ...(containerDetails ? { containerDetails } : {}), source,
      vehicleStatus: capabilityVehicleStatus,
      capacityStatus: capabilityCapacityStatus,
    })),
    vehicleMatchStatus: vehicleStatus,
    capacityMatchStatus: capacityStatusSummary,
    matchQuality: vehicleStatus === 'verify' || capacityStatusSummary === 'verify' ? 'verify'
      : hasVehicleFilter || hasCapacityFilter ? 'strong' : 'route',
  };
}

module.exports = {
  normalizeLocation,
  locationsCompatible,
  cityPattern,
  parseCapacity,
  capacityStatus,
  matchBrokerToRouteEnquiry,
};
