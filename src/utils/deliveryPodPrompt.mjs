export async function markDeliveredAndOfferPod({ loadId, markDelivered, onDelivered }) {
  const completedLoad = await markDelivered(loadId);
  await onDelivered(completedLoad);
  return completedLoad;
}
