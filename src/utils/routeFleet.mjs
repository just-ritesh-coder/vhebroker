export function summarizeRouteFleet(fleetByRoute, route) {
  const from = typeof route === 'object' && route ? route.from || '' : '';
  const to = typeof route === 'object' && route ? route.to || '' : '';
  const routeLabel = typeof route === 'string' ? route : `${from} → ${to}`;

  let routeFleet;
  if (Array.isArray(fleetByRoute)) {
    routeFleet = fleetByRoute.find(
      (item) => item.from?.toLowerCase() === from.toLowerCase() && item.to?.toLowerCase() === to.toLowerCase()
    );
  } else if (fleetByRoute && typeof fleetByRoute === 'object') {
    routeFleet = fleetByRoute[routeLabel];
  }

  const items = Array.isArray(routeFleet) ? routeFleet : routeFleet ? [routeFleet] : [];
  if (items.length === 0) return null;

  return items.reduce((summary, item) => {
    summary.availableQuantity += Number(item.availableQuantity) || 0;
    summary.totalQuantity += Number(item.totalQuantity) || 0;

    const types = Array.isArray(item.vehicleTypes)
      ? item.vehicleTypes
      : item.vehicleType
        ? [item.vehicleType]
        : [];
    for (const type of types) {
      if (!summary.vehicleTypes.includes(type)) summary.vehicleTypes.push(type);
    }

    return summary;
  }, { availableQuantity: 0, totalQuantity: 0, vehicleTypes: [] });
}
