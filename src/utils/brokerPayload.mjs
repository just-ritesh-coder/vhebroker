export function brokerPayload(form, previousCapabilities = [], accountType = 'admin') {
  const { vehicleCapabilities, ...payload } = form;
  const capabilities = vehicleCapabilities.map(({ vehicleType, capacityTons }) => ({
    vehicleType, capacityTons: Number(capacityTons),
  }));
  if (capabilities.length !== previousCapabilities.length || capabilities.some((entry, index) =>
    entry.vehicleType !== previousCapabilities[index].vehicleType ||
    entry.capacityTons !== previousCapabilities[index].capacityTons
  )) {
    payload.vehicleCapabilities = capabilities;
  }
  if (accountType === 'employee') delete payload.status;
  return payload;
}
