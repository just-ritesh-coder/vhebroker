import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from './Modal';
import { FormInput } from './FormFields';
import CityAutocomplete from './CityAutocomplete';
import { PrimaryButton, SecondaryButton } from './Buttons';
import { lrPartyService } from '../services/lrPartyService';
import { lrBrokerService } from '../services/lrBrokerService';
import { loadService } from '../services/loadService';
import { buildLoadEditPayload, loadToForm, validateLoadEdit } from '../utils/loadEdit.mjs';
import { MAX_LOAD_POINTS, addLoadPoint, cleanLoadPoints, removeLoadPoint } from '../utils/loadPoints.mjs';
import { MAX_EWAY_BILLS, addEwayBill, cleanEwayBills, removeEwayBill, validateEwayBills } from '../utils/ewayBills.mjs';
import { MAX_LOAD_PARTIES, cleanLoadParties, duplicateLoadPartyIndexes, emptyLoadParty } from '../utils/loadParties.mjs';
import { localDateInputValue } from '../utils/dateInput.mjs';

const createEmptyForm = () => ({ from: '', to: '', lrNumber: '', memoNumber: '', loadDate: localDateInputValue(), packageQuantity: '', weight: '', weightUnit: 'KG', consignors: [emptyLoadParty()], loadingPoints: [''], consignees: [emptyLoadParty()], unloadingPoints: [''], vehicleNumber: '', driverMobile: '', lrBroker: { name: '', contactNumber: '' }, broker: '', brokerSnapshotOriginal: { name: '', companyName: '', mobile: '' }, brokerSnapshotChanged: false, ewayBills: [{ number: '', expiryDate: '' }], loadedAt: '', unloadedAt: '' });
const localTimestamp = (date, time, endOfDay = false) => date ? `${date}T${time || (endOfDay ? '23:59' : '00:00')}:00+05:30` : null;

function LRPartyAutocomplete({ label, value, onChange, error, id, excludedPartyIds = [] }) {
  const [query, setQuery] = useState(value.name || '');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);
  useEffect(() => setQuery(value.name || ''), [value.name]);
  useEffect(() => {
    const term = query.trim(); const request = ++requestId.current;
    if (term.length < 2) { setItems([]); setLoading(false); return undefined; }
    const timer = setTimeout(() => {
      setLoading(true);
      lrPartyService.list({ q: term, limit: 8 })
        .then((data) => { if (request === requestId.current) setItems((data.parties || []).filter((party) => !excludedPartyIds.includes(String(party._id || party.id || '')))); })
        .catch(() => { if (request === requestId.current) setItems([]); })
        .finally(() => { if (request === requestId.current) setLoading(false); });
    }, 160);
    return () => clearTimeout(timer);
  }, [query]);
  function typeName(name) { onChange({ ...value, party: null, name }); setQuery(name); }
  // LRParty suggestions are local snapshots, not references to the Party collection.
  function select(item) { const name = item.name || ''; onChange({ party: null, name, contactNumber: item.contactNumber || '' }); setQuery(name); setItems([]); }
  const visibleItems = items.filter((item) => !excludedPartyIds.includes(String(item._id || item.id || '')));
  return <div className="min-w-0 space-y-2">
    <label htmlFor={id} className="form-label">{label}</label>
    <div className="relative">
      <input id={id} autoComplete="off" className={`form-input w-full ${error ? 'border-red-400' : ''}`} value={query} onChange={(event) => typeName(event.target.value)} placeholder="Search saved Parties or type a new name" aria-autocomplete="list" aria-expanded={visibleItems.length > 0} />
      {loading && <span role="status" className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">Searching</span>}
      {visibleItems.length > 0 && <div role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 max-h-52 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">{visibleItems.map((item) => <button type="button" role="option" aria-selected="false" key={item._id || item.id} className="block min-h-12 w-full px-3 py-2 text-left hover:bg-slate-50" onClick={() => select(item)}><span className="block break-words text-sm font-medium text-slate-800">{item.name}</span><span className="block text-xs text-slate-500">{item.contactNumber || 'No saved contact'}</span></button>)}</div>}
    </div>
    <FormInput id={`${id}-contact`} label="Contact Number" type="tel" inputMode="tel" value={value.contactNumber || ''} onChange={(event) => onChange({ ...value, contactNumber: event.target.value })} />
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
  </div>;
}

function LRBrokerAutocomplete({ value, onChange }) {
  const [query, setQuery] = useState(value.name || ''); const [items, setItems] = useState([]); const [loading, setLoading] = useState(false); const [activeIndex, setActiveIndex] = useState(-1); const requestId = useRef(0);
  useEffect(() => setQuery(value.name || ''), [value.name]);
  useEffect(() => {
    const term = query.trim(); const request = ++requestId.current;
    if (term.length < 2) { setItems([]); setLoading(false); setActiveIndex(-1); return undefined; }
    const timer = setTimeout(() => {
      setLoading(true);
      lrBrokerService.list({ q: term, limit: 8 })
        .then((data) => { if (request === requestId.current) { setItems(data.brokers || []); setActiveIndex(-1); } })
        .catch(() => { if (request === requestId.current) setItems([]); })
        .finally(() => { if (request === requestId.current) setLoading(false); });
    }, 160);
    return () => clearTimeout(timer);
  }, [query]);
  function typeName(name) { onChange({ name, contactNumber: '' }); setQuery(name); setActiveIndex(-1); }
  function select(item) { const name = item.name || ''; onChange({ name, contactNumber: item.contactNumber || '' }); setQuery(name); setItems([]); setActiveIndex(-1); }
  function handleKeyDown(event) {
    if (!items.length) return;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActiveIndex((current) => (current + 1) % items.length); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActiveIndex((current) => current <= 0 ? items.length - 1 : current - 1); }
    else if (event.key === 'Enter' && activeIndex >= 0) { event.preventDefault(); select(items[activeIndex]); }
    else if (event.key === 'Escape') { setItems([]); setActiveIndex(-1); }
  }
  const listId = 'lr-broker-suggestions';
  return <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
    <div className="relative min-w-0"><label htmlFor="load-entry-lr-broker-name" className="form-label">Broker Name</label><input id="load-entry-lr-broker-name" autoComplete="off" className="form-input w-full" value={query} onChange={(event) => typeName(event.target.value)} onKeyDown={handleKeyDown} placeholder="Search saved Brokers or type a new name" role="combobox" aria-autocomplete="list" aria-expanded={items.length > 0} aria-controls={listId} aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined} />{loading && <span role="status" className="absolute right-3 top-9 text-xs text-slate-500">Searching</span>}{items.length > 0 && <div id={listId} role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 max-h-52 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">{items.map((item, index) => <button type="button" role="option" aria-selected={index === activeIndex} id={`${listId}-${index}`} key={item._id} className={`block min-h-12 w-full px-3 py-2 text-left ${index === activeIndex ? 'bg-slate-100' : 'hover:bg-slate-50'}`} onMouseEnter={() => setActiveIndex(index)} onClick={() => select(item)}><span className="block break-words text-sm font-medium text-slate-800">{item.name}</span><span className="block text-xs text-slate-500">{item.contactNumber || 'No saved contact'}</span></button>)}</div>}</div>
    <FormInput id="load-entry-lr-broker-contact" label="Contact Number" type="tel" inputMode="tel" value={value.contactNumber || ''} onChange={(event) => onChange({ ...value, contactNumber: event.target.value })} />
  </div>;
}

export default function LoadEntryForm({ isOpen, onClose, onCreated, onCreateStarted, onUpdated, showToast, load = null }) {
  const editing = Boolean(load);
  const [form, setForm] = useState(createEmptyForm); const [errors, setErrors] = useState({}); const [saving, setSaving] = useState(false); const savingRef = useRef(false);
  useEffect(() => { if (isOpen) { setForm(load ? loadToForm(load) : createEmptyForm()); setErrors({}); } }, [isOpen, load]);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const setParty = (field, index, value) => setForm((current) => ({ ...current, [field]: current[field].map((party, row) => row === index ? value : party) }));
  const addParty = (field) => setForm((current) => current[field].length >= MAX_LOAD_PARTIES ? current : ({ ...current, [field]: [...current[field], emptyLoadParty()] }));
  const removeParty = (field, index) => setForm((current) => ({ ...current, [field]: current[field].filter((_, row) => row !== index) }));
  const setPoint = (field, index, value) => setForm((current) => ({ ...current, [field]: current[field].map((point, pointIndex) => pointIndex === index ? value : point) }));
  const addPoint = (field) => setForm((current) => ({ ...current, [field]: addLoadPoint(current[field]) }));
  const removePoint = (field, index) => setForm((current) => ({ ...current, [field]: removeLoadPoint(current[field], index) }));
  const setEwayBill = (index, key, value) => setForm((current) => ({ ...current, ewayBills: current.ewayBills.map((bill, billIndex) => billIndex === index ? { ...bill, [key]: value } : bill) }));
  const addEwayBillRow = () => setForm((current) => ({ ...current, ewayBills: addEwayBill(current.ewayBills) }));
  const removeEwayBillRow = (index) => setForm((current) => ({ ...current, ewayBills: removeEwayBill(current.ewayBills, index) }));
  const pointList = (field, label, placeholder) => <div className="min-w-0 space-y-2">
    {form[field].map((point, index) => <div key={`${field}-${index}`} className="flex min-w-0 items-end gap-2">
      <div className="min-w-0 flex-1"><CityAutocomplete id={`load-entry-${field}-${index + 1}`} label={`${label} ${index + 1}`} placeholder={placeholder} value={point || ''} onChange={(value) => setPoint(field, index, value)} minChars={2} /></div>
      {form[field].length > 1 && <button type="button" aria-label={`Remove ${label} ${index + 1}`} className="mb-0.5 min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100" onClick={() => removePoint(field, index)}>Remove</button>}
    </div>)}
    {form[field].length < MAX_LOAD_POINTS && <button type="button" className="min-h-11 rounded-lg px-2 text-sm font-semibold text-navy-700 hover:bg-slate-50" onClick={() => addPoint(field)}>+ Add Point</button>}
  </div>;
  const partyList = (field, role) => {
    const rows = form[field] || [emptyLoadParty()];
    const duplicateRows = new Set(duplicateLoadPartyIndexes(rows));
    return <div className="min-w-0 space-y-3">{rows.map((party, index) => <div key={`${role}-${index}`} className="min-w-0 rounded-lg border border-slate-100 p-3 sm:border-0 sm:p-0">
      {rows.length > 1 && <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-slate-600">{role} {index + 1}</span>{index > 0 && <button type="button" aria-label={`Remove ${role} ${index + 1}`} className="min-h-9 rounded px-2 text-xs font-medium text-slate-600 hover:bg-slate-100" onClick={() => removeParty(field, index)}>Remove</button>}</div>}
      <LRPartyAutocomplete id={`load-entry-${role.toLowerCase()}-${index + 1}`} label={rows.length > 1 ? `${role} ${index + 1} Party Name` : `${role} Party Name`} value={party} onChange={(value) => setParty(field, index, value)} error={duplicateRows.has(index) ? 'Select each saved Party only once' : ''} excludedPartyIds={rows.filter((_, row) => row !== index).map((entry) => String(entry.party || '')).filter(Boolean)} />
    </div>)}{rows.length < MAX_LOAD_PARTIES && <button type="button" className="min-h-11 rounded-lg px-2 text-sm font-semibold text-navy-700 hover:bg-slate-50" onClick={() => addParty(field)}>+ Add Party</button>}</div>;
  };
  function validateCreate() { const next = {}; for (const field of ['from', 'to', 'lrNumber']) if (!form[field].trim()) next[field] = 'Required'; if (!/^\d{4}-\d{2}-\d{2}$/.test(form.loadDate || '')) next.loadDate = 'Required'; if (form.packageQuantity !== '' && Number(form.packageQuantity) < 0) next.packageQuantity = 'Must be non-negative'; if (form.weight !== '' && Number(form.weight) < 0) next.weight = 'Must be non-negative'; if (form.driverMobile && !/^[6-9]\d{9}$/.test(form.driverMobile.replace(/\D/g, ''))) next.driverMobile = 'Enter a valid 10-digit mobile'; for (const field of ['consignors', 'consignees']) if (duplicateLoadPartyIndexes(form[field]).length) next[field] = 'Select each saved Party only once'; const ewayError = validateEwayBills(form.ewayBills); if (ewayError) next.ewayBills = ewayError; setErrors(next); return Object.keys(next).length === 0; }
  async function submit(event) {
    event.preventDefault();
    if (savingRef.current) return;
    if (editing) { const next = validateLoadEdit(form, load.status); setErrors(next); if (Object.keys(next).length) return; }
    else if (!validateCreate()) return;
    savingRef.current = true; setSaving(true);
    try {
      if (editing) {
        await loadService.update(load._id || load.id, buildLoadEditPayload(form));
        showToast('Load updated successfully.', 'success'); onClose(); onUpdated();
      } else {
        onCreateStarted?.();
        const consignors = cleanLoadParties(form.consignors); const consignees = cleanLoadParties(form.consignees);
        const data = { from: form.from.trim(), to: form.to.trim(), lrNumber: form.lrNumber.trim(), memoNumber: form.memoNumber.trim(), loadDate: form.loadDate, packageQuantity: form.packageQuantity === '' ? undefined : Number(form.packageQuantity), weight: form.weight === '' ? undefined : Number(form.weight), weightUnit: form.weightUnit, consignors, consignor: consignors[0] || emptyLoadParty(), loadingPoints: cleanLoadPoints(form.loadingPoints), consignees, consignee: consignees[0] || emptyLoadParty(), unloadingPoints: cleanLoadPoints(form.unloadingPoints), vehicleNumber: form.vehicleNumber.trim(), driverMobile: form.driverMobile.replace(/\D/g, ''), lrBroker: { name: form.lrBroker.name.trim(), contactNumber: form.lrBroker.contactNumber.trim() }, ewayBills: cleanEwayBills(form.ewayBills).map((bill) => ({ number: bill.number, expiryDate: localTimestamp(bill.expiryDate, '23:59', true) })) };
        const createdLoad = await loadService.create(data);
        showToast('Load entry created successfully.', 'success'); setForm(createEmptyForm()); setErrors({}); onClose(); onCreated?.(createdLoad);
      }
    } catch (err) {
      const details = err.data?.error?.details || {};
      const duplicateConflict = details.code === 'PARTY_DUPLICATE_CONFLICT';
      const candidateNames = (details.candidates || []).map((candidate) => candidate.companyName).filter(Boolean);
      setErrors(duplicateConflict ? { ...details, [`${details.role}Duplicate`]: `Possible duplicate found${candidateNames.length ? `: ${candidateNames.join(', ')}` : ''}. Choose an existing Party or check the details again.` } : details);
      showToast(duplicateConflict ? `Possible duplicate ${details.role || 'Party'} found. Review the Party and check again before saving.` : err.status === 409 ? 'A load with this LR number already exists.' : (err.message || (editing ? 'Unable to update load.' : 'Unable to save load entry.')), 'error');
    } finally { savingRef.current = false; setSaving(false); }
  }
  return (
    <Modal isOpen={isOpen} onClose={saving ? () => {} : onClose} title={editing ? 'Edit Load' : 'New Load Entry'} size="wide">
      <form onSubmit={submit} className="load-entry-form flex min-h-full flex-col">
        <div className="load-form-content flex-1 space-y-5 p-5">
          <p className="text-sm text-slate-500">{editing ? 'Correct load details. Operational status changes remain in the load workflow.' : 'Enter LR, party, vehicle and loading details.'}</p>
          <section className="space-y-3"><h3 className="text-sm font-semibold text-slate-800">Route &amp; LR Details</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div><FormInput id="load-entry-business-date" label="Load Date" type="date" value={form.loadDate || ''} onChange={(event) => set('loadDate', event.target.value)} error={errors.loadDate} />{editing && <p className="mt-1 text-xs text-slate-500">LR / business date</p>}</div>
              <CityAutocomplete id="load-entry-from" label="From" required value={form.from} onChange={(value) => set('from', value)} error={errors.from} />
              <CityAutocomplete id="load-entry-to" label="To" required value={form.to} onChange={(value) => set('to', value)} error={errors.to} />
              <FormInput id="load-entry-lr" label="LR Number" required value={form.lrNumber} onChange={(event) => set('lrNumber', event.target.value)} error={errors.lrNumber} />
              <FormInput id="load-entry-memo" label="Memo Number" value={form.memoNumber} onChange={(event) => set('memoNumber', event.target.value)} placeholder="e.g. VHE/26-27/145" />
              <FormInput id="load-entry-packages" label="Package Quantity" type="number" min="0" value={form.packageQuantity} onChange={(event) => set('packageQuantity', event.target.value)} error={errors.packageQuantity} />
              <div className="min-w-0"><label htmlFor="load-entry-weight" className="form-label">Weight</label><div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2"><input id="load-entry-weight" className={`form-input min-w-0 ${errors.weight ? 'border-red-400' : ''}`} type="number" min="0" step="any" value={form.weight} onChange={(event) => set('weight', event.target.value)} aria-label="Weight" /><select id="load-entry-unit" className="form-select min-w-0 px-2" aria-label="Weight Unit" value={form.weightUnit} onChange={(event) => set('weightUnit', event.target.value)}><option value="KG">KG</option><option value="MT">MT</option></select></div>{errors.weight && <p className="mt-1 text-xs text-red-500">{errors.weight}</p>}</div>
            </div>
          </section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold text-slate-800">Consignor &amp; Loading</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {partyList('consignors', 'Consignor')}{errors.consignors && <p role="alert" className="text-xs text-red-600">{errors.consignors}</p>}
            {pointList('loadingPoints', 'Loading Point', 'e.g. Bhiwandi Godown')}
          </div></section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold text-slate-800">Consignee &amp; Unloading</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {partyList('consignees', 'Consignee')}{errors.consignees && <p role="alert" className="text-xs text-red-600">{errors.consignees}</p>}
            {pointList('unloadingPoints', 'Unloading Point', 'e.g. Bangalore')}
          </div></section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold text-slate-800">Vehicle Details</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormInput id="load-entry-vehicle" label="Vehicle Number" placeholder="KA-10-A-6789" value={form.vehicleNumber} onChange={(event) => set('vehicleNumber', event.target.value)} error={errors.vehicleNumber} />
            <FormInput id="load-entry-driver" label="Driver Mobile" type="tel" inputMode="tel" value={form.driverMobile} onChange={(event) => set('driverMobile', event.target.value)} error={errors.driverMobile} />
          </div></section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><div className="flex items-baseline justify-between"><h3 className="text-sm font-semibold text-slate-800">Broker</h3><span className="text-xs text-slate-500">Optional</span></div>
            <LRBrokerAutocomplete value={form.lrBroker} onChange={(value) => { set('lrBroker', value); if (editing) set('brokerSnapshotChanged', true); }} />
          </section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold text-slate-800">E-Way Bills &amp; Operational Dates</h3>
            <div className="space-y-3">{form.ewayBills.map((bill, index) => <div key={`eway-${index}`} className="grid min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <FormInput id={`load-entry-eway-number-${index + 1}`} label={`E-Way Bill ${index + 1} Number`} type="text" inputMode="numeric" value={bill.number || ''} onChange={(event) => setEwayBill(index, 'number', event.target.value)} />
              <FormInput id={`load-entry-eway-expiry-${index + 1}`} label="Expiry Date" type="date" value={bill.expiryDate || ''} onChange={(event) => setEwayBill(index, 'expiryDate', event.target.value)} />
              {form.ewayBills.length > 1 && <button type="button" aria-label={`Remove E-Way Bill ${index + 1}`} className="mb-0.5 min-h-11 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100" onClick={() => removeEwayBillRow(index)}>Remove</button>}
            </div>)}</div>
            {form.ewayBills.length < MAX_EWAY_BILLS && <button type="button" className="min-h-11 rounded-lg px-2 text-sm font-semibold text-navy-700 hover:bg-slate-50" onClick={addEwayBillRow}>+ Add E-Way Bill</button>}
            {errors.ewayBills && <p className="text-xs text-red-500" role="alert">{errors.ewayBills}</p>}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {editing && <FormInput id="load-entry-loaded-at" label="Actual Loading Date" type="date" value={form.loadedAt || ''} onChange={(event) => set('loadedAt', event.target.value)} error={errors.loadedAt} />}
            {editing && <FormInput id="load-entry-unloaded-at" label="Delivery Date" type="date" value={form.unloadedAt || ''} onChange={(event) => set('unloadedAt', event.target.value)} error={errors.unloadedAt} />}
          </div></section>
        </div>
        <div className="load-form-footer sticky bottom-0 z-10 flex justify-end gap-2 border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur"><SecondaryButton type="button" onClick={onClose} disabled={saving}>Cancel</SecondaryButton><PrimaryButton type="submit" disabled={saving}>{saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : editing ? 'Save Changes' : 'Create Load'}</PrimaryButton></div>
      </form>
    </Modal>
  );
}
