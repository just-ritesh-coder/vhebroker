const INDIA_TIME_ZONE = 'Asia/Kolkata';

function inputDateTime(value) {
  if (!value) return { date: '', time: '' };
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: INDIA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const part = Object.fromEntries(parts.map(({ type, value: item }) => [type, item]));
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` };
}

function inputDate(value) {
  return value ? inputDateTime(value).date : '';
}

function referenceId(value) {
  if (!value) return '';
  return String(typeof value === 'object' ? value._id || value.id || '' : value);
}

export function loadToForm(load) {
  const loaded = inputDateTime(load.loadedAt);
  const unloaded = inputDateTime(load.unloadedAt);
  return {
    from: load.from || '', to: load.to || '', lrNumber: load.lrNumber || '',
    packageQuantity: load.packageQuantity ?? '', weight: load.weight ?? '', weightUnit: load.weightUnit || 'KG',
    consignor: { party: referenceId(load.consignor?.party), name: load.consignor?.name || '' },
    loadingPoint: load.loadingPoint || '',
    consignee: { party: referenceId(load.consignee?.party), name: load.consignee?.name || '' },
    unloadingPoint: load.unloadingPoint || '', vehicleNumber: load.vehicleNumber || '',
    driverMobile: load.driverMobile || '', broker: referenceId(load.broker || load.brokerSnapshot?.broker),
    brokerName: load.brokerSnapshot?.companyName || load.brokerSnapshot?.name || '',
    ewayBillNumber: load.ewayBillNumber || '', ewayBillExpiresAt: inputDate(load.ewayBillExpiresAt),
    loadDate: loaded.date, loadTime: loaded.time, unloadDate: unloaded.date, unloadTime: unloaded.time,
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
  if ((form.loadDate && !form.loadTime) || (!form.loadDate && form.loadTime)) errors.loadTime = 'Enter both load date and time';
  if ((form.unloadDate && !form.unloadTime) || (!form.unloadDate && form.unloadTime)) errors.unloadTime = 'Enter both unload date and time';
  if (form.consignor.name.trim() === '' && !form.consignor.party) errors.consignor = 'Enter or select a consignor';
  if (form.consignee.name.trim() === '' && !form.consignee.party) errors.consignee = 'Enter or select a consignee';
  if (form.unloadDate && !form.loadDate) errors.unloadDate = 'Load date is required before unload date';
  if (status !== 'pending_loading' && !form.loadDate) errors.loadTime = 'Load date and time are required for this load';
  if (status === 'completed' && !form.unloadDate) errors.unloadTime = 'Unload date and time are required for a completed load';
  if (form.loadDate && form.loadTime && form.unloadDate && form.unloadTime) {
    if (new Date(localTimestamp(form.unloadDate, form.unloadTime)) < new Date(localTimestamp(form.loadDate, form.loadTime))) {
      errors.unloadTime = 'Unload time cannot be earlier than load time';
    }
  }
  return errors;
}

export function buildLoadEditPayload(form) {
  const loadedAt = form.loadDate ? localTimestamp(form.loadDate, form.loadTime) : null;
  const unloadedAt = form.unloadDate ? localTimestamp(form.unloadDate, form.unloadTime) : null;
  return {
    from: form.from.trim(), to: form.to.trim(), lrNumber: form.lrNumber.trim(),
    packageQuantity: form.packageQuantity === '' ? null : Number(form.packageQuantity),
    weight: form.weight === '' ? null : Number(form.weight), weightUnit: form.weightUnit,
    consignor: { party: form.consignor.party || null, name: form.consignor.name.trim() },
    loadingPoint: form.loadingPoint.trim(),
    consignee: { party: form.consignee.party || null, name: form.consignee.name.trim() },
    unloadingPoint: form.unloadingPoint.trim(), vehicleNumber: form.vehicleNumber.trim(),
    driverMobile: form.driverMobile.replace(/\D/g, ''), broker: form.broker || null,
    ewayBillNumber: form.ewayBillNumber.trim(),
    ewayBillExpiresAt: form.ewayBillExpiresAt ? localTimestamp(form.ewayBillExpiresAt, '23:59', true) : null,
    loadedAt, unloadedAt,
  };
}
