import { INDIAN_LOCATIONS } from '../data/sampleData.js';
import { INDIA_DISTRICT_LOCATIONS } from '../data/indiaDistrictLocations.mjs';
import { LOCATION_ALIASES } from '../data/locationAliases.mjs';

export const ROUTE_VEHICLE_TYPES = ['Full Body', 'Container', 'Open Body', 'Trailer', 'Pickup', 'Other'];
export const ROUTE_CAPACITY_UNITS = ['MT', 'KG', 'Ton'];
const DEFAULT_LOCATIONS = [...INDIAN_LOCATIONS, ...INDIA_DISTRICT_LOCATIONS, { city: 'Bengaluru', state: 'Karnataka' }];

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

const normalizedPlace = (value) => String(value || '').normalize('NFKC').trim().toLocaleLowerCase('en-IN').replace(/\s+/g, ' ');

export function canonicalCityName(cityName, locations = DEFAULT_LOCATIONS) {
  const trimmed = String(cityName || '').trim();
  if (!trimmed) return '';
  const key = normalizedPlace(trimmed);
  for (const loc of locations || []) {
    if (loc?.city && normalizedPlace(loc.city) === key) return loc.city;
  }
  return trimmed;
}

export function suggestDestinationState(cityName, locations = DEFAULT_LOCATIONS) {
  const raw = normalizedPlace(cityName);
  if (!raw) return { state: '', status: 'empty', ambiguous: false, candidates: [] };
  const canonical = LOCATION_ALIASES.has(raw) ? normalizedPlace(LOCATION_ALIASES.get(raw)) : raw;
  const states = new Set();
  for (const loc of locations || []) {
    if (!loc?.city || !loc?.state) continue;
    if (normalizedPlace(loc.city) === canonical) states.add(loc.state);
  }
  const candidates = [...states];
  if (candidates.length === 1) return { state: candidates[0], status: 'suggested', ambiguous: false, candidates };
  if (candidates.length > 1) return { state: '', status: 'ambiguous', ambiguous: true, candidates };
  return { state: '', status: 'custom', ambiguous: false, candidates: [] };
}

export function isCapabilityConfigured(capability) {
  return Boolean(
    capability?.vehicleType?.trim() ||
    capability?.customVehicleType?.trim() ||
    capability?.capacity?.trim() ||
    capability?.capacityUnit?.trim() ||
    capability?.containerDetails?.trim(),
  );
}

export function routeHasConfiguredCapabilities(destination) {
  return Boolean(destination?.capabilities?.some(isCapabilityConfigured));
}

function capabilityDuplicateKey(capability) {
  const type = actualVehicleType(capability).toLowerCase();
  return [
    type,
    (capability?.capacity || '').trim(),
    capability?.capacityUnit || '',
    type === 'container' ? (capability?.containerDetails || '').trim().toLowerCase() : '',
  ].join('|');
}

export function upsertRouteCapability(groups = [], { groupId, destinationId, capability }) {
  const list = Array.isArray(groups) ? groups : [];
  const group = list.find((g) => g._groupId === groupId);
  const destination = group?.destinations?.find((d) => d._destinationId === destinationId);
  if (!group || !destination) return { groups: list, error: 'Select a valid service route first' };
  if (!isCapabilityConfigured(capability)) {
    return { groups: list, error: 'Select a vehicle type or enter capacity details before adding' };
  }
  const rowErrors = validateBrokerRoutes([{ ...capability, _rowId: 'cap', from: group.from, to: destination.to }]);
  const firstError = Object.values(rowErrors)[0];
  if (firstError) return { groups: list, error: firstError };

  const key = capabilityDuplicateKey(capability);
  if (destination.capabilities.some((existing) => isCapabilityConfigured(existing) && capabilityDuplicateKey(existing) === key)) {
    return { groups: list, error: 'This exact capability is already added for this route' };
  }

  const normalizedCap = {
    ...capability,
    containerDetails: capability.vehicleType === 'Container' ? (capability.containerDetails || '') : '',
    customVehicleType: capability.vehicleType === 'Other' ? (capability.customVehicleType || '') : '',
  };
  const replacePlaceholder = destination.capabilities.length === 1 && !isCapabilityConfigured(destination.capabilities[0]);
  const nextCapabilities = replacePlaceholder ? [normalizedCap] : [...destination.capabilities, normalizedCap];
  return {
    groups: list.map((g) => (g._groupId !== groupId ? g : {
      ...g,
      destinations: g.destinations.map((d) => (d._destinationId !== destinationId ? d : { ...d, capabilities: nextCapabilities })),
    })),
    error: null,
  };
}

export function updateRouteCapability(groups = [], { groupId, destinationId, rowId, capability }) {
  const list = Array.isArray(groups) ? groups : [];
  const group = list.find((g) => g._groupId === groupId);
  const destination = group?.destinations?.find((d) => d._destinationId === destinationId);
  if (!group || !destination) return { groups: list, error: 'Select a valid service route first' };
  if (!isCapabilityConfigured(capability)) {
    return { groups: list, error: 'Select a vehicle type or enter capacity details' };
  }
  const rowErrors = validateBrokerRoutes([{ ...capability, _rowId: rowId, from: group.from, to: destination.to }]);
  const firstError = Object.values(rowErrors)[0];
  if (firstError) return { groups: list, error: firstError };

  const key = capabilityDuplicateKey(capability);
  if (destination.capabilities.some((existing) => existing._rowId !== rowId && isCapabilityConfigured(existing) && capabilityDuplicateKey(existing) === key)) {
    return { groups: list, error: 'This exact capability is already added for this route' };
  }

  const normalizedCap = {
    ...capability,
    _rowId: rowId,
    containerDetails: capability.vehicleType === 'Container' ? (capability.containerDetails || '') : '',
    customVehicleType: capability.vehicleType === 'Other' ? (capability.customVehicleType || '') : '',
  };
  return {
    groups: list.map((g) => (g._groupId !== groupId ? g : {
      ...g,
      destinations: g.destinations.map((d) => (d._destinationId !== destinationId ? d : {
        ...d,
        capabilities: d.capabilities.map((c) => (c._rowId === rowId ? normalizedCap : c)),
      })),
    })),
    error: null,
  };
}

export function upsertQuickBrokerRoute(groups = [], { from, to, groupId, destinationId, capabilityId }) {
  const trimmedFrom = String(from || '').trim();
  const trimmedTo = String(to || '').trim();
  const fromKey = locationKey(trimmedFrom);
  const toKey = locationKey(trimmedTo);
  const list = Array.isArray(groups) ? groups : [];
  if (list.some((g) => locationKey(g.from) === fromKey && g.destinations?.some((d) => locationKey(d.to) === toKey))) {
    return { groups: list, error: 'This route is already configured' };
  }
  const newDestination = { _destinationId: destinationId, to: trimmedTo, capabilities: [createBrokerRoute(capabilityId)] };
  const existingGroup = list.find((g) => locationKey(g.from) === fromKey);
  const nextGroups = existingGroup
    ? list.map((g) => (g._groupId === existingGroup._groupId ? { ...g, destinations: [...g.destinations, newDestination] } : g))
    : [...list, { _groupId: groupId, from: trimmedFrom, destinations: [newDestination] }];
  return { groups: nextGroups, error: null };
}

export function updateQuickBrokerRoute(groups = [], { groupId, destinationId, from, to, nextGroupId }) {
  const trimmedFrom = String(from || '').trim();
  const trimmedTo = String(to || '').trim();
  const fromKey = locationKey(trimmedFrom);
  const toKey = locationKey(trimmedTo);
  const list = Array.isArray(groups) ? groups : [];
  const duplicate = list.some((g) => locationKey(g.from) === fromKey && g.destinations?.some(
    (d) => (g._groupId !== groupId || d._destinationId !== destinationId) && locationKey(d.to) === toKey,
  ));
  if (duplicate) return { groups: list, error: 'This route is already configured' };

  const sourceGroup = list.find((g) => g._groupId === groupId);
  const sourceDest = sourceGroup?.destinations?.find((d) => d._destinationId === destinationId);
  if (!sourceGroup || !sourceDest) return { groups: list, error: null };

  if (locationKey(sourceGroup.from) === fromKey) {
    return {
      groups: list.map((g) => (g._groupId !== groupId ? g : {
        ...g,
        from: trimmedFrom,
        destinations: g.destinations.map((d) => (d._destinationId !== destinationId ? d : { ...d, to: trimmedTo })),
      })),
      error: null,
    };
  }

  const updatedDest = { ...sourceDest, to: trimmedTo };
  const withoutSource = list.map((g) => (g._groupId !== groupId ? g : {
    ...g,
    destinations: g.destinations.filter((d) => d._destinationId !== destinationId),
  })).filter((g) => g.destinations.length > 0);

  const targetGroup = withoutSource.find((g) => locationKey(g.from) === fromKey);
  const nextGroups = targetGroup
    ? withoutSource.map((g) => (g._groupId === targetGroup._groupId ? { ...g, destinations: [...g.destinations, updatedDest] } : g))
    : [...withoutSource, { _groupId: nextGroupId, from: trimmedFrom, destinations: [updatedDest] }];
  return { groups: nextGroups, error: null };
}

export function removeQuickBrokerRoute(groups = [], groupId, destinationId) {
  return (Array.isArray(groups) ? groups : [])
    .map((g) => (g._groupId !== groupId ? g : { ...g, destinations: g.destinations.filter((d) => d._destinationId !== destinationId) }))
    .filter((g) => g.destinations.length > 0);
}
