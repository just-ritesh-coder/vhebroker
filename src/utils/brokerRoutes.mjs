export const ROUTE_VEHICLE_TYPES = ['Full Body', 'Container', 'Open Body', 'Trailer', 'Pickup', 'Other'];
export const ROUTE_CAPACITY_UNITS = ['MT', 'KG', 'Ton'];

export function createBrokerRoute(rowId) {
  return { _rowId: rowId, vehicleType: '', customVehicleType: '', capacity: '', capacityUnit: '', containerDetails: '' };
}

export function removeBrokerRoute(routes, rowId) {
  return (Array.isArray(routes) ? routes : []).filter((route) => route._rowId !== rowId);
}

export function createBrokerDestination(destinationId, capabilityId) {
  return { _destinationId: destinationId, to: '', capabilities: [createBrokerRoute(capabilityId)] };
}

export function createBrokerRouteGroup(groupId, destinationId = `${groupId}-destination-0`, capabilityId = `${groupId}-route-0`) {
  return { _groupId: groupId, from: '', destinations: [createBrokerDestination(destinationId, capabilityId)] };
}

export function addBrokerRouteGroup(groups, group) {
  return [...(Array.isArray(groups) ? groups : []), group];
}

export function addBrokerDestination(groups, groupId, destination) {
  return (Array.isArray(groups) ? groups : []).map((group) => group._groupId === groupId
    ? { ...group, destinations: [...group.destinations, destination] } : group);
}

export function removeBrokerRouteGroup(groups, groupId) {
  return (Array.isArray(groups) ? groups : []).filter((group) => group._groupId !== groupId);
}

export function removeBrokerDestination(groups, groupId, destinationId) {
  return (Array.isArray(groups) ? groups : []).map((group) => group._groupId === groupId
    ? { ...group, destinations: group.destinations.filter((destination) => destination._destinationId !== destinationId) } : group);
}

export function addBrokerCapability(groups, groupId, destinationId, capability) {
  return (Array.isArray(groups) ? groups : []).map((group) => group._groupId !== groupId ? group : {
    ...group,
    destinations: group.destinations.map((destination) => destination._destinationId !== destinationId ? destination : {
      ...destination, capabilities: [...destination.capabilities, capability],
    }),
  });
}

export function removeBrokerCapability(groups, groupId, destinationId, capabilityId) {
  return (Array.isArray(groups) ? groups : []).map((group) => group._groupId !== groupId ? group : {
    ...group,
    destinations: group.destinations.map((destination) => {
      if (destination._destinationId !== destinationId) return destination;
      if (destination.capabilities.length <= 1) {
        return { ...destination, capabilities: [createBrokerRoute(capabilityId)] };
      }
      return { ...destination, capabilities: destination.capabilities.filter((capability) => capability._rowId !== capabilityId) };
    }),
  });
}

const locationKey = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();

export function flattenBrokerRouteGroups(groups = []) {
  const flat = [];
  for (const group of Array.isArray(groups) ? groups : []) {
    for (const destination of Array.isArray(group?.destinations) ? group.destinations : []) {
      const capabilities = Array.isArray(destination?.capabilities) && destination.capabilities.length
        ? destination.capabilities : [createBrokerRoute(`${group?._groupId}-${destination?._destinationId}-empty`)];
      for (const capability of capabilities) {
        flat.push({ ...capability, from: group?.from || '', to: destination?.to || '' });
      }
    }
  }
  return flat;
}

function isGroupedRoutes(routes) {
  return Array.isArray(routes) && routes.some((route) => Array.isArray(route?.destinations));
}

function actualVehicleType(route) {
  if (route.vehicleType === 'Other') return route.customVehicleType?.trim() || (route.legacyOther ? 'Other' : '');
  return route.vehicleType?.trim() || '';
}

export function brokerRoutesForForm(routes = []) {
  const groups = [];
  const groupsByOrigin = new Map();
  let rowIndex = 0;

  for (const route of Array.isArray(routes) ? routes : []) {
    const from = typeof route?.from === 'string' ? route.from : '';
    const to = typeof route?.to === 'string' ? route.to : '';
    const fromKey = locationKey(from);
    let group = groupsByOrigin.get(fromKey);
    if (!group) {
      group = { _groupId: `saved-group-${groups.length}`, from, destinations: [] };
      groupsByOrigin.set(fromKey, group);
      groups.push(group);
    }
    const toKey = locationKey(to);
    let destination = group.destinations.find((entry) => locationKey(entry.to) === toKey);
    if (!destination) {
      destination = { _destinationId: `saved-destination-${group.destinations.length}`, to, capabilities: [] };
      group.destinations.push(destination);
    }

    const storedType = typeof route?.vehicleType === 'string' ? route.vehicleType.trim() : '';
    const isKnownType = ROUTE_VEHICLE_TYPES.includes(storedType);
    const isOther = storedType === 'Other';
    destination.capabilities.push({
      _rowId: `saved-route-${rowIndex++}`,
      vehicleType: isKnownType ? storedType : storedType ? 'Other' : '',
      customVehicleType: storedType && !isKnownType ? storedType : '',
      legacyOther: isOther,
      capacity: typeof route?.capacity === 'string' ? route.capacity : route?.capacity == null ? '' : String(route.capacity),
      capacityUnit: typeof route?.capacityUnit === 'string' ? route.capacityUnit : '',
      containerDetails: storedType.toLowerCase() === 'container' && typeof route?.containerDetails === 'string' ? route.containerDetails : '',
    });
  }

  return groups;
}

export function serializeBrokerRoutes(routes = []) {
  const flat = isGroupedRoutes(routes) ? flattenBrokerRouteGroups(routes) : (Array.isArray(routes) ? routes : []);
  return flat.map((route) => {
    const result = { from: String(route.from || '').trim(), to: String(route.to || '').trim() };
    const vehicleType = actualVehicleType(route);
    const capacity = typeof route.capacity === 'string' ? route.capacity.trim() : '';
    const capacityUnit = route.capacityUnit?.trim() || '';
    const containerDetails = vehicleType.toLowerCase() === 'container' && typeof route.containerDetails === 'string' ? route.containerDetails.trim() : '';
    if (vehicleType) result.vehicleType = vehicleType;
    if (capacity) result.capacity = capacity;
    if (capacityUnit) result.capacityUnit = capacityUnit;
    if (vehicleType.toLowerCase() === 'container') result.containerDetails = containerDetails;
    return result;
  });
}

function validationRows(routes) {
  return isGroupedRoutes(routes) ? flattenBrokerRouteGroups(routes) : (Array.isArray(routes) ? routes : []);
}

export function validateBrokerRoutes(routes = []) {
  const errors = {};
  const seen = new Set();
  for (const [index, route] of validationRows(routes).entries()) {
    const rowId = route._rowId ?? index;
    const from = typeof route.from === 'string' ? route.from.trim() : '';
    const to = typeof route.to === 'string' ? route.to.trim() : '';
    if (!from) errors[`route-${rowId}-from`] = 'Origin is required';
    if (!to) errors[`route-${rowId}-to`] = 'Destination is required';
    if (!from || !to) continue;
    if (from.toLowerCase() === to.toLowerCase()) {
      errors[`route-${rowId}-to`] = 'Origin and destination cannot be the same';
      continue;
    }

    const vehicleType = actualVehicleType(route);
    if (route.vehicleType === 'Other' && !vehicleType) {
      errors[`route-${rowId}-customVehicleType`] = 'Enter the custom vehicle type';
    } else if (vehicleType.length > 100) {
      errors[`route-${rowId}-customVehicleType`] = 'Vehicle type must be 100 characters or fewer';
    }
    if (route.capacity && route.capacity.trim().length > 50) {
      errors[`route-${rowId}-capacity`] = 'Capacity must be 50 characters or fewer';
    }
    if (route.vehicleType?.toLowerCase() === 'container' && typeof route.containerDetails === 'string' && route.containerDetails.trim().length > 200) {
      errors[`route-${rowId}-containerDetails`] = 'Container details must be 200 characters or fewer';
    }
    if (route.capacityUnit && !ROUTE_CAPACITY_UNITS.includes(route.capacityUnit)) {
      errors[`route-${rowId}-capacityUnit`] = 'Select MT, KG, or Ton';
    }

    const key = [from.toLowerCase(), to.toLowerCase(), vehicleType.toLowerCase(), (route.capacity || '').trim(), route.capacityUnit || '', vehicleType.toLowerCase() === 'container' ? (route.containerDetails || '').trim().toLowerCase() : ''].join('|');
    if (seen.has(key)) errors[`route-${rowId}-from`] = 'This exact route capability is already added';
    seen.add(key);
  }
  return errors;
}

export function routeCapabilityLabel(route) {
  const parts = [];
  if (route?.vehicleType) parts.push(route.vehicleType);
  if (route?.capacity) parts.push(`${route.capacity}${route.capacityUnit ? ` ${route.capacityUnit}` : ''}`);
  else if (route?.capacityUnit) parts.push(route.capacityUnit);
  if (route?.vehicleType?.toLowerCase() === 'container' && typeof route.containerDetails === 'string' && route.containerDetails.trim()) parts.push(route.containerDetails.trim());
  return parts.join(String.fromCharCode(32, 0x2022, 32));
}
