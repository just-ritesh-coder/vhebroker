export function loadActivityEntries(history, remarks) {
  const systemEntries = Array.isArray(history) ? history.map((entry, index) => ({
    ...entry,
    kind: 'system',
    activityId: `history:${entry._id || `${entry.event || 'event'}-${entry.at || index}`}`,
    occurredAt: entry.at || null,
  })) : [];
  const remarkEntries = Array.isArray(remarks) ? remarks.map((remark, index) => ({
    ...remark,
    kind: 'remark',
    event: 'remark_added',
    activityId: `remark:${remark._id || remark.requestId || `${remark.createdAt || 'legacy'}-${index}`}`,
    occurredAt: remark.createdAt || null,
  })) : [];

  return [...systemEntries, ...remarkEntries].sort((left, right) => {
    const leftTime = left.occurredAt ? new Date(left.occurredAt).getTime() : 0;
    const rightTime = right.occurredAt ? new Date(right.occurredAt).getTime() : 0;
    return rightTime - leftTime;
  });
}
