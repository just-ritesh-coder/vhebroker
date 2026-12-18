const INDIA_TIME_ZONE = 'Asia/Kolkata';

function inputDate(value) {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: INDIA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const part = Object.fromEntries(parts.map(({ type, value: item }) => [type, item]));
  return `${part.year}-${part.month}-${part.day}`;
}

function referenceId(value) {
  if (!value) return '';
  return String(typeof value === 'object' ? value._id || value.id || '' : value);
}

export function loadToForm(load) {
  const brokerSnapshot = load.brokerSnapshot || {};
  const brokerId = referenceId(load.broker || brokerSnapshot.broker);
  const hasBrokerSnapshot = [brokerSnapshot.name, brokerSnapshot.companyName, brokerSnapshot.mobile].some((value) => typeof value === 'string' && value.trim());
  return {
    from: load.from || '', to: load.to || '', lrNumber: load.lrNumber || '', memoNumber: load.memoNumber || '',
    packageQuantity: load.packageQuantity ?? '', weight: load.weight ?? '', weightUnit: load.weightUnit || 'KG',
    consignor: { party: referenceId(load.consignor?.party), name: load.consignor?.name || '' },
    loadingPoint: load.loadingPoint || '',
    consignee: { party: referenceId(load.consignee?.party), name: load.consignee?.name || '' },
    unloadingPoint: load.unloadingPoint || '', vehicleNumber: load.vehicleNumber || '',
    driverMobile: load.driverMobile || '', broker: brokerId, brokerName: brokerSnapshot.companyName || brokerSnapshot.name || '',
    brokerMode: brokerId ? 'existing' : hasBrokerSnapshot ? 'custom' : 'none',
    customBroker: brokerId ? { name: '', companyName: '', mobile: '' } : { name: brokerSnapshot.name || '', companyName: brokerSnapshot.companyName || '', mobile: brokerSnapshot.mobile || '' },
    ewayBillNumber: load.ewayBillNumber || '', ewayBillExpiresAt: inputDate(load.ewayBillExpiresAt),
  };
}

function localTimestamp(date, time, endOfDay = false) {
  if (!date) return null;
  return `${date}T${time || (endOfDay ? '23:59' : '00:00')}:00+05:30`;
}

export function validateLoadEdit(form, status) {
  const errors = {};
  for (const field of ['from', 'to', 'lrNumber']) if (!form[field].trim()) errors[field] = 'Required';
  if (form.packageQuantity !== '' && (Number.isNaN(Number(form.packageQuantity)) || Number(form.packageQuantity) < 0)) errors.packageQuantity = 'Must be non-negative';
  if (form.weight !== '' && (Number.isNaN(Number(form.weight)) || Number(form.weight) < 0)) errors.weight = 'Must be non-negative';
  if (form.driverMobile && !/^[6-9]\d{9}$/.test(form.driverMobile.replace(/\D/g, ''))) errors.driverMobile = 'Enter a valid 10-digit mobile';
  if (form.consignor.name.trim() === '' && !form.consignor.party) errors.consignor = 'Enter or select a consignor';
  if (form.consignee.name.trim() === '' && !form.consignee.party) errors.consignee = 'Enter or select a consignee';
  if (form.brokerMode === 'custom' && !form.customBroker?.name?.trim()) errors.customBrokerName = 'Broker name is required';
  return errors;
}

export function buildLoadEditPayload(form) {
  return {
    from: form.from.trim(), to: form.to.trim(), lrNumber: form.lrNumber.trim(), memoNumber: (form.memoNumber || '').trim(),
    packageQuantity: form.packageQuantity === '' ? null : Number(form.packageQuantity),
    weight: form.weight === '' ? null : Number(form.weight), weightUnit: form.weightUnit,
    consignor: { party: form.consignor.party || null, name: form.consignor.name.trim() },
    loadingPoint: form.loadingPoint.trim(),
    consignee: { party: form.consignee.party || null, name: form.consignee.name.trim() },
    unloadingPoint: form.unloadingPoint.trim(), vehicleNumber: form.vehicleNumber.trim(),
    driverMobile: form.driverMobile.replace(/\D/g, ''),
    ...(form.brokerMode === 'custom'
      ? { customBroker: { name: form.customBroker.name.trim(), companyName: form.customBroker.companyName.trim(), mobile: form.customBroker.mobile.trim() } }
      : { broker: form.broker || null }),
    ewayBillNumber: form.ewayBillNumber.trim(),
    ewayBillExpiresAt: form.ewayBillExpiresAt ? localTimestamp(form.ewayBillExpiresAt, '23:59', true) : null,
  };
}
