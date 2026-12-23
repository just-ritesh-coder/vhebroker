const INDIA_TIME_ZONE = 'Asia/Kolkata';
import { cleanLoadPoints, loadPointsFromRecord } from './loadPoints.mjs';
import { cleanEwayBills, ewayBillsFromLoad, validateEwayBills } from './ewayBills.mjs';
import { cleanLoadParties, duplicateLoadPartyIndexes, loadPartiesFromRecord } from './loadParties.mjs';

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

function parseIndiaCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const [year, month, day] = value.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (utcDate.getUTCFullYear() !== year || utcDate.getUTCMonth() !== month - 1 || utcDate.getUTCDate() !== day) return null;
  return new Date(Date.UTC(year, month - 1, day) - (5 * 60 + 30) * 60 * 1000);
}

export function correctedIndiaTimestamp(dateValue, originalValue, field) {
  if (!dateValue) return null;
  const indiaMidnight = parseIndiaCalendarDate(dateValue);
  if (!indiaMidnight) return null;
  if (originalValue && inputDate(originalValue) === dateValue) return new Date(originalValue);

  let millisAfterMidnight = field === 'unloadedAt' ? 24 * 60 * 60 * 1000 - 1 : 0;
  if (originalValue) {
    const original = new Date(originalValue);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: INDIA_TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit',
      fractionalSecondDigits: 3, hourCycle: 'h23',
    }).formatToParts(original);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    millisAfterMidnight = (((Number(values.hour) * 60 + Number(values.minute)) * 60 + Number(values.second)) * 1000) + Number(values.fractionalSecond || 0);
  }
  return new Date(indiaMidnight.getTime() + millisAfterMidnight);
}

export function loadToForm(load) {
  const brokerSnapshot = load.brokerSnapshot || {};
  const brokerId = referenceId(load.broker || brokerSnapshot.broker);
  const storedEwayBills = ewayBillsFromLoad(load).map((bill) => ({ ...bill, expiryDate: inputDate(bill.expiryDate) }));
  const ewayBills = storedEwayBills.length ? storedEwayBills : [{ number: '', expiryDate: '' }];
  return {
    from: load.from || '', to: load.to || '', lrNumber: load.lrNumber || '', memoNumber: load.memoNumber || '', loadDate: typeof load.loadDate === 'string' ? load.loadDate : '',
    packageQuantity: load.packageQuantity ?? '', weight: load.weight ?? '', weightUnit: load.weightUnit || 'KG',
    consignors: loadPartiesFromRecord(load, 'consignor', { keepEmpty: true }),
    loadingPoints: loadPointsFromRecord(load, 'loadingPoints', 'loadingPoint'),
    consignees: loadPartiesFromRecord(load, 'consignee', { keepEmpty: true }),
    unloadingPoints: loadPointsFromRecord(load, 'unloadingPoints', 'unloadingPoint'), vehicleNumber: load.vehicleNumber || '',
    driverMobile: load.driverMobile || '', broker: brokerId,
    lrBroker: { name: brokerSnapshot.name || brokerSnapshot.companyName || '', contactNumber: brokerSnapshot.mobile || '' },
    brokerSnapshotOriginal: { name: brokerSnapshot.name || '', companyName: brokerSnapshot.companyName || '', mobile: brokerSnapshot.mobile || '' },
    brokerSnapshotChanged: false,
    ewayBillNumber: load.ewayBillNumber || '', ewayBillExpiresAt: inputDate(load.ewayBillExpiresAt),
    ewayBills, ewayBillsOriginal: storedEwayBills.map((bill) => ({ ...bill })),
    loadedAt: inputDate(load.loadedAt), unloadedAt: inputDate(load.unloadedAt), loadedAtOriginal: load.loadedAt || null, unloadedAtOriginal: load.unloadedAt || null,
  };
}

function localTimestamp(date, time, endOfDay = false) {
  if (!date) return null;
  return `${date}T${time || (endOfDay ? '23:59' : '00:00')}:00+05:30`;
}

export function validateLoadEdit(form, status) {
  const errors = {};
  for (const field of ['from', 'to', 'lrNumber']) if (!form[field].trim()) errors[field] = 'Required';
  if (form.loadDate && !/^\d{4}-\d{2}-\d{2}$/.test(form.loadDate)) errors.loadDate = 'Enter a valid date';
  if (form.packageQuantity !== '' && (Number.isNaN(Number(form.packageQuantity)) || Number(form.packageQuantity) < 0)) errors.packageQuantity = 'Must be non-negative';
  if (form.weight !== '' && (Number.isNaN(Number(form.weight)) || Number(form.weight) < 0)) errors.weight = 'Must be non-negative';
  if (form.driverMobile && !/^[6-9]\d{9}$/.test(form.driverMobile.replace(/\D/g, ''))) errors.driverMobile = 'Enter a valid 10-digit mobile';
  for (const field of ['consignors', 'consignees']) if (duplicateLoadPartyIndexes(form[field]).length) errors[field] = 'Select each saved Party only once';
  const ewayBills = cleanEwayBills(form.ewayBills);
  const originalEwayBills = cleanEwayBills(form.ewayBillsOriginal);
  if (JSON.stringify(ewayBills) !== JSON.stringify(originalEwayBills)) {
    const ewayError = validateEwayBills(form.ewayBills);
    if (ewayError) errors.ewayBills = ewayError;
  }
  const loadedDate = form.loadedAt ? correctedIndiaTimestamp(form.loadedAt, form.loadedAtOriginal, 'loadedAt') : null;
  const unloadedDate = form.unloadedAt ? correctedIndiaTimestamp(form.unloadedAt, form.unloadedAtOriginal, 'unloadedAt') : null;
  if (form.loadedAt && !loadedDate) errors.loadedAt = 'Enter a valid date';
  if (form.unloadedAt && !unloadedDate) errors.unloadedAt = 'Enter a valid date';
  if (loadedDate && unloadedDate && loadedDate > unloadedDate) errors.unloadedAt = 'Delivery date must be on or after Loading Date';
  if (!form.loadedAt && form.loadedAtOriginal && (form.unloadedAt || ['loaded', 'in_transit', 'completed'].includes(status))) errors.loadedAt = 'Loading Date is required for this Load';
  if (!form.unloadedAt && form.unloadedAtOriginal && status === 'completed') errors.unloadedAt = 'Completed loads require a delivery date';
  return errors;
}

export function buildLoadEditPayload(form) {
  const ewayBills = cleanEwayBills(form.ewayBills);
  const originalEwayBills = cleanEwayBills(form.ewayBillsOriginal);
  const consignors = cleanLoadParties(form.consignors);
  const consignees = cleanLoadParties(form.consignees);
  const firstConsignor = consignors[0] || { party: null, name: '', contactNumber: '' };
  const firstConsignee = consignees[0] || { party: null, name: '', contactNumber: '' };
  return {
    from: form.from.trim(), to: form.to.trim(), lrNumber: form.lrNumber.trim(), memoNumber: (form.memoNumber || '').trim(),
    ...(form.loadDate ? { loadDate: form.loadDate } : {}),
    packageQuantity: form.packageQuantity === '' ? null : Number(form.packageQuantity),
    weight: form.weight === '' ? null : Number(form.weight), weightUnit: form.weightUnit,
    consignors,
    consignor: firstConsignor,
    loadingPoints: cleanLoadPoints(form.loadingPoints),
    consignees,
    consignee: firstConsignee,
    unloadingPoints: cleanLoadPoints(form.unloadingPoints), vehicleNumber: form.vehicleNumber.trim(),
    driverMobile: form.driverMobile.replace(/\D/g, ''),
    ...(form.brokerSnapshotChanged
      ? { lrBroker: { name: form.lrBroker.name.trim(), contactNumber: form.lrBroker.contactNumber.trim() } }
      : form.broker
        ? { broker: form.broker }
        : form.brokerSnapshotOriginal?.name || form.brokerSnapshotOriginal?.companyName || form.brokerSnapshotOriginal?.mobile
          ? { customBroker: { name: form.brokerSnapshotOriginal.name, companyName: form.brokerSnapshotOriginal.companyName, mobile: form.brokerSnapshotOriginal.mobile } }
          : { broker: null }),
    ...(JSON.stringify(ewayBills) !== JSON.stringify(originalEwayBills)
      ? { ewayBills: ewayBills.map((bill) => ({ number: bill.number, expiryDate: bill.expiryDate ? localTimestamp(bill.expiryDate, '23:59', true) : '' })) }
      : {}),
    ...(form.loadedAt !== inputDate(form.loadedAtOriginal) && (form.loadedAt || form.loadedAtOriginal)
      ? { loadedAt: form.loadedAt ? correctedIndiaTimestamp(form.loadedAt, form.loadedAtOriginal, 'loadedAt').toISOString() : null } : {}),
    ...(form.unloadedAt !== inputDate(form.unloadedAtOriginal) && (form.unloadedAt || form.unloadedAtOriginal)
      ? { unloadedAt: form.unloadedAt ? correctedIndiaTimestamp(form.unloadedAt, form.unloadedAtOriginal, 'unloadedAt').toISOString() : null } : {}),
  };
}
