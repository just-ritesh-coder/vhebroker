function referenceId(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return String(value._id || value.id || '');
}

export function brokerModeFromLoad(load = {}) {
  const snapshot = load.brokerSnapshot || {};
  if (referenceId(load.broker || snapshot.broker)) return 'existing';
  if ([snapshot.name, snapshot.companyName, snapshot.mobile].some((value) => typeof value === 'string' && value.trim())) return 'custom';
  return 'none';
}

export function brokerAssignmentPayload(mode, { brokerId = '', customBroker = {} } = {}) {
  if (mode === 'existing') {
    const id = referenceId(brokerId);
    if (!id) return { error: 'Select an existing Broker.' };
    return { payload: { broker: id } };
  }
  if (mode === 'custom') {
    const name = typeof customBroker.name === 'string' ? customBroker.name.trim() : '';
    if (!name) return { error: 'Broker name is required.' };
    return { payload: { customBroker: {
      name,
      companyName: typeof customBroker.companyName === 'string' ? customBroker.companyName.trim() : '',
      mobile: typeof customBroker.mobile === 'string' ? customBroker.mobile.trim() : '',
    } } };
  }
  if (mode === 'none') return { payload: { broker: null } };
  return { error: 'Choose a Broker mode.' };
}
