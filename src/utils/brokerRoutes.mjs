export const ROUTE_VEHICLE_TYPES = ['Full Body', 'Container', 'Open Body', 'Trailer', 'Pickup', 'Other'];
export const ROUTE_CAPACITY_UNITS = ['MT', 'KG', 'Ton'];

export function createBrokerRoute(rowId) {
  return { _rowId: rowId, from: '', to: '', vehicleType: '', customVehicleType: '', capacity: '', capacityUnit: '', containerDetails: '' };
}

export function removeBrokerRoute(routes, rowId) {
  return (Array.isArray(routes) ? routes : []).filter((route) => route._rowId !== rowId);
}

function actualVehicleType(route) {
  if (route.vehicleType === 'Other') return route.customVehicleType?.trim() || (route.legacyOther ? 'Other' : '');
  return route.vehicleType?.trim() || '';
}

export function brokerRoutesForForm(routes = []) {
  return (Array.isArray(routes) ? routes : []).map((route, index) => {
    const storedType = typeof route?.vehicleType === 'string' ? route.vehicleType.trim() : '';
    const isKnownType = ROUTE_VEHICLE_TYPES.includes(storedType);
    const isOther = storedType === 'Other';
    return {
      _rowId: `saved-${index}`,
      from: typeof route?.from === 'string' ? route.from : '',
      to: typeof route?.to === 'string' ? route.to : '',
      vehicleType: isKnownType ? storedType : storedType ? 'Other' : '',
      customVehicleType: storedType && !isKnownType ? storedType : '',
      legacyOther: isOther,
      capacity: typeof route?.capacity === 'string' ? route.capacity : route?.capacity == null ? '' : String(route.capacity),
      capacityUnit: typeof route?.capacityUnit === 'string' ? route.capacityUnit : '',
      containerDetails: storedType.toLowerCase() === 'container' && typeof route?.containerDetails === 'string' ? route.containerDetails : '',
    };
  });
}

export function serializeBrokerRoutes(routes = []) {
  return (Array.isArray(routes) ? routes : []).map((route) => {
    const result = { from: route.from.trim(), to: route.to.trim() };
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

export function validateBrokerRoutes(routes = []) {
  const errors = {};
  const seen = new Set();
  for (const [index, route] of (Array.isArray(routes) ? routes : []).entries()) {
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
  return parts.join(' • ');
}
