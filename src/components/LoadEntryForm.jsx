import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import Modal from './Modal';
import { FormInput } from './FormFields';
import CityAutocomplete from './CityAutocomplete';
import { PrimaryButton, SecondaryButton } from './Buttons';
import { partyService } from '../services/partyService';
import { brokerService } from '../services/brokerService';
import { loadService } from '../services/loadService';
import { buildLoadEditPayload, loadToForm, validateLoadEdit } from '../utils/loadEdit.mjs';
import { createEmptyLoadPartyDrafts, createEmptyLoadPartyDuplicateChecks, updateLoadPartyDraft, updateLoadPartyDuplicateCheck, invalidateLoadPartyDuplicateCheck, isPartyDuplicateIdentityField, selectedLoadPartyCandidate, validateNewPartyDraft } from '../utils/loadPartyDraft.mjs';

const EMPTY = { from: '', to: '', lrNumber: '', memoNumber: '', packageQuantity: '', weight: '', weightUnit: 'KG', consignor: { party: null, name: '' }, loadingPoint: '', consignee: { party: null, name: '' }, unloadingPoint: '', vehicleNumber: '', driverMobile: '', broker: '', brokerName: '', brokerMode: 'existing', customBroker: { name: '', companyName: '', mobile: '' }, ewayBillNumber: '', ewayBillExpiresAt: '', loadDate: '' };
const localTimestamp = (date, time, endOfDay = false) => date ? `${date}T${time || (endOfDay ? '23:59' : '00:00')}:00+05:30` : null;

function PartyPicker({ label, value, onChange, error, kind, allowNew = false, mode = 'existing', onModeChange, draft, onDraftChange, draftErrors = {}, duplicateCheck, onCheckDuplicate, onUseExisting }) {
  const [query, setQuery] = useState(''); const [items, setItems] = useState([]); const [loading, setLoading] = useState(false); const requestId = useRef(0);
  const search = (next) => { setQuery(next); const id = ++requestId.current; if (next.trim().length < 2) { setItems([]); return; } setLoading(true); const service = kind === 'party' ? partyService.list({ q: next.trim(), page: 1, limit: 8 }) : brokerService.list({ q: next.trim(), page: 1, limit: 8 }); service.then((data) => { if (id === requestId.current) setItems(kind === 'party' ? (data.parties || []) : (data.brokers || [])); }).catch(() => { if (id === requestId.current) setItems([]); }).finally(() => id === requestId.current && setLoading(false)); };
  const select = (item) => { const id = item._id || item.id; const name = kind === 'party' ? item.companyName : (item.companyName || item.name || ''); onChange({ party: id, name, display: name, item }); setQuery(''); setItems([]); };
  const hasDuplicateIdentity = Boolean(draft && (draft.companyName.trim() || draft.mobile.trim() || draft.gstin.trim()));
  const duplicateResult = duplicateCheck?.result;
  return <div className="relative min-w-0">
    <label className="form-label">{label}</label>
    {allowNew && <div role="group" aria-label={`${label} entry mode`} className="mb-2 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
      <button type="button" aria-pressed={mode === 'existing'} onClick={() => onModeChange('existing')} className={`min-h-9 rounded-md px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500 ${mode === 'existing' ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}>Existing Party</button>
      <button type="button" aria-pressed={mode === 'new'} onClick={() => onModeChange('new')} className={`min-h-9 rounded-md px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500 ${mode === 'new' ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}>Add New Party</button>
    </div>}
    {allowNew && mode === 'new' ? <div role="group" aria-label={`New ${label} details`} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormInput id={`load-${kind}-company-name`} label="Party / Company Name" required value={draft.companyName} onChange={(event) => onDraftChange('companyName', event.target.value)} error={draftErrors.companyName} />
        <FormInput id={`load-${kind}-email`} label="Email" type="email" required value={draft.email} onChange={(event) => onDraftChange('email', event.target.value)} error={draftErrors.email} />
        <FormInput id={`load-${kind}-contact-person`} label="Contact Person" value={draft.contactPerson} onChange={(event) => onDraftChange('contactPerson', event.target.value)} />
        <FormInput id={`load-${kind}-mobile`} label="Mobile / Phone" type="tel" inputMode="tel" value={draft.mobile} onChange={(event) => onDraftChange('mobile', event.target.value)} />
        <FormInput id={`load-${kind}-gstin`} label="GSTIN" value={draft.gstin} onChange={(event) => onDraftChange('gstin', event.target.value)} />
        <CityAutocomplete id={`load-${kind}-city`} label="City" value={draft.city} onChange={(city) => onDraftChange('city', city)} minChars={2} />
        <FormInput id={`load-${kind}-address`} label="Address" value={draft.address} onChange={(event) => onDraftChange('address', event.target.value)} className="sm:col-span-2" />
      </div>
      <button type="button" className="min-h-10 rounded-lg border border-navy-600 px-3 py-2 text-sm font-semibold text-navy-700 disabled:cursor-not-allowed disabled:opacity-50" disabled={!hasDuplicateIdentity || duplicateCheck?.status === 'checking'} onClick={onCheckDuplicate}>{duplicateCheck?.status === 'checking' ? 'Checking Existing Parties…' : 'Check Existing Party'}</button>
      <div aria-live="polite" className="space-y-2">
        {duplicateCheck?.status === 'error' && <p role="alert" className="text-sm text-red-600">{duplicateCheck.error || 'Could not check existing Parties. Please retry.'}</p>}
        {duplicateCheck?.status === 'ready' && duplicateResult?.classification === 'exact_gstin' && <p role="status" className="text-sm font-semibold text-emerald-700">Existing Party Found by GSTIN.</p>}
        {duplicateCheck?.status === 'ready' && duplicateResult?.classification === 'exact_mobile' && <p role="status" className="text-sm font-semibold text-emerald-700">Existing Party Found by mobile.</p>}
        {duplicateCheck?.status === 'ready' && duplicateResult?.classification === 'possible_name' && <p role="status" className="text-sm font-semibold text-amber-700">Possible Existing Party. Review before selecting.</p>}
        {duplicateCheck?.status === 'ready' && duplicateResult?.classification === 'ambiguous' && <p role="alert" className="text-sm font-semibold text-amber-800">Multiple possible Parties found. Select the correct record explicitly or keep this draft unresolved.</p>}
        {duplicateCheck?.status === 'ready' && duplicateResult?.classification === 'conflict' && <p role="alert" className="text-sm font-semibold text-rose-700">GSTIN and mobile match different Parties. Review carefully; no Party was selected.</p>}
        {duplicateCheck?.status === 'ready' && duplicateResult?.classification === 'none' && <p role="status" className="text-sm text-slate-600">No existing Party found. This Party can be created as new after verification.</p>}
        {duplicateCheck?.status === 'ready' && (duplicateResult?.candidates || []).map((candidate) => <article key={candidate.id} className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-sm"><p className="break-words font-semibold text-slate-800">{candidate.companyName || 'Unnamed Party'}</p><p className="break-words text-xs text-slate-600">{[candidate.contactPerson, candidate.mobile, candidate.gstin, candidate.city].filter(Boolean).join(' · ')}</p><p className="text-[11px] text-slate-500">Match: {(candidate.matchTypes || []).join(', ')}</p></div>
          <button type="button" className="min-h-10 shrink-0 rounded-lg bg-navy-700 px-3 py-2 text-xs font-semibold text-white" onClick={() => onUseExisting(candidate)}>Use Existing Party</button>
        </article>)}
      </div>
      <p className="text-xs text-slate-600">A new Party is created and linked when this Load is saved.</p>{error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div> : <>
      {value.party ? <div className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-emerald-900">{value.name || value.display || value.item?.companyName || 'Selected record'}</p>
          {(value.item?.city || value.item?.mobile || value.item?.contactPerson) && <p className="mt-0.5 break-words text-xs text-emerald-800">{[value.item?.city, value.item?.mobile || value.item?.contactPerson].filter(Boolean).join(' · ')}</p>}
        </div>
        <button type="button" aria-label={`Change or clear ${label}`} className="min-h-9 shrink-0 rounded-md px-2 text-xs font-semibold text-emerald-800 underline underline-offset-2 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600" onClick={() => onChange({ party: null, name: '' })}>Change</button>
      </div> : <><div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" /><input className={`form-input w-full pl-9 ${error ? 'border-red-400' : ''}`} placeholder={`Search ${kind === 'party' ? 'existing Party' : 'Broker'}`} value={query} onChange={(e) => search(e.target.value)} />{loading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-slate-400" />}</div>{items.length > 0 && <div className="absolute z-20 left-0 right-0 mt-1 rounded-lg border border-slate-200 bg-white shadow-lg max-h-48 overflow-auto">{items.map((item) => <button type="button" key={item._id || item.id} className="block w-full text-left px-3 py-2 hover:bg-slate-50 text-sm" onClick={() => select(item)}><span className="block font-medium text-slate-800">{kind === 'party' ? item.companyName : (item.companyName || item.name)}</span><span className="block text-xs text-slate-500">{item.mobile || item.contactPerson || ''}</span></button>)}</div>}</>}
      {kind === 'party' && !allowNew && <input className={`form-input w-full mt-2 ${error ? 'border-red-400' : ''}`} placeholder="Manual name" value={value.party ? '' : value.name} onChange={(e) => onChange({ party: null, name: e.target.value })} />}
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </>}
  </div>;
}

export default function LoadEntryForm({ isOpen, onClose, onCreated, onCreateStarted, onUpdated, showToast, load = null }) {
  const editing = Boolean(load);
  const [form, setForm] = useState(EMPTY); const [errors, setErrors] = useState({}); const [saving, setSaving] = useState(false); const savingRef = useRef(false);
  const [partyModes, setPartyModes] = useState({ consignor: 'existing', consignee: 'existing' });
  const [partyDrafts, setPartyDrafts] = useState(createEmptyLoadPartyDrafts);
  const [partyDuplicateChecks, setPartyDuplicateChecks] = useState(createEmptyLoadPartyDuplicateChecks);
  const duplicateCheckRequests = useRef({ consignor: 0, consignee: 0 });
  useEffect(() => { if (isOpen) { setForm(load ? loadToForm(load) : EMPTY); setErrors({}); setPartyModes({ consignor: 'existing', consignee: 'existing' }); setPartyDrafts(createEmptyLoadPartyDrafts()); setPartyDuplicateChecks(createEmptyLoadPartyDuplicateChecks()); duplicateCheckRequests.current = { consignor: 0, consignee: 0 }; } }, [isOpen, load]);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  function setBrokerMode(mode) {
    setForm((current) => ({ ...current, brokerMode: mode, broker: '', brokerName: '' }));
    setErrors((current) => ({ ...current, customBrokerName: undefined }));
  }
  const setPartyDraft = (role, field, value) => {
    setPartyDrafts((current) => updateLoadPartyDraft(current, role, field, value));
    if (isPartyDuplicateIdentityField(field)) {
      duplicateCheckRequests.current[role] += 1;
      setPartyDuplicateChecks((current) => invalidateLoadPartyDuplicateCheck(current, role));
    }
  };
  const setPartyMode = (role, mode) => { setPartyModes((current) => ({ ...current, [role]: mode })); if (mode === 'new') set(role, { party: null, name: '' }); setErrors((current) => ({ ...current, [role]: undefined, [`${role}Draft`]: undefined })); };
  async function checkPartyDuplicates(role) {
    const requestId = ++duplicateCheckRequests.current[role];
    const draft = partyDrafts[role];
    setPartyDuplicateChecks((current) => updateLoadPartyDuplicateCheck(current, role, { status: 'checking', result: null, error: '' }));
    try {
      const result = await partyService.checkDuplicate({ companyName: draft.companyName, mobile: draft.mobile, gstin: draft.gstin });
      if (requestId === duplicateCheckRequests.current[role]) setPartyDuplicateChecks((current) => updateLoadPartyDuplicateCheck(current, role, { status: 'ready', result, error: '' }));
    } catch (requestError) {
      if (requestId === duplicateCheckRequests.current[role]) setPartyDuplicateChecks((current) => updateLoadPartyDuplicateCheck(current, role, { status: 'error', result: null, error: requestError.message || 'Could not check existing Parties. Please retry.' }));
    }
  }
  function useExistingParty(role, candidate) {
    const selectedParty = selectedLoadPartyCandidate(candidate);
    if (!selectedParty) return;
    duplicateCheckRequests.current[role] += 1;
    set(role, selectedParty);
    setPartyModes((current) => ({ ...current, [role]: 'existing' }));
    setPartyDuplicateChecks((current) => updateLoadPartyDuplicateCheck(current, role, { status: 'idle', result: null, error: '' }));
    setErrors((current) => ({ ...current, [role]: undefined, [`${role}Draft`]: undefined }));
  }
  function validateCreate() { const next = {}; for (const field of ['from', 'to', 'lrNumber']) if (!form[field].trim()) next[field] = 'Required'; if (form.packageQuantity !== '' && Number(form.packageQuantity) < 0) next.packageQuantity = 'Must be non-negative'; if (form.weight !== '' && Number(form.weight) < 0) next.weight = 'Must be non-negative'; if (form.driverMobile && !/^[6-9]\d{9}$/.test(form.driverMobile.replace(/\D/g, ''))) next.driverMobile = 'Enter a valid 10-digit mobile'; if (form.brokerMode === 'custom' && !form.customBroker.name.trim()) next.customBrokerName = 'Broker name is required'; for (const role of ['consignor', 'consignee']) { if (partyModes[role] === 'new') { const draftErrors = validateNewPartyDraft(partyDrafts[role]); if (Object.keys(draftErrors).length) next[`${role}Draft`] = draftErrors; const check = partyDuplicateChecks[role]; if (check.status !== 'ready' || check.result?.classification !== 'none') next[`${role}Duplicate`] = check.status === 'ready' ? 'Resolve the duplicate result before saving as new.' : 'Check existing Parties before saving this new Party.'; } else if (!form[role].party) next[role] = role === 'consignor' ? 'Select an existing consignor Party' : 'Select an existing consignee Party'; } setErrors(next); return Object.keys(next).length === 0; }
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
        const data = { from: form.from.trim(), to: form.to.trim(), lrNumber: form.lrNumber.trim(), memoNumber: form.memoNumber.trim(), packageQuantity: form.packageQuantity === '' ? undefined : Number(form.packageQuantity), weight: form.weight === '' ? undefined : Number(form.weight), weightUnit: form.weightUnit, consignor: { party: partyModes.consignor === 'existing' ? (form.consignor.party || undefined) : undefined, name: partyModes.consignor === 'existing' ? form.consignor.name.trim() : '' }, ...(partyModes.consignor === 'new' ? { consignorNewParty: partyDrafts.consignor } : {}), loadingPoint: form.loadingPoint.trim(), consignee: { party: partyModes.consignee === 'existing' ? (form.consignee.party || undefined) : undefined, name: partyModes.consignee === 'existing' ? form.consignee.name.trim() : '' }, ...(partyModes.consignee === 'new' ? { consigneeNewParty: partyDrafts.consignee } : {}), unloadingPoint: form.unloadingPoint.trim(), vehicleNumber: form.vehicleNumber.trim(), driverMobile: form.driverMobile.replace(/\D/g, ''), ...(form.brokerMode === 'custom' ? { customBroker: { name: form.customBroker.name.trim(), companyName: form.customBroker.companyName.trim(), mobile: form.customBroker.mobile.trim() } } : form.brokerMode === 'existing' && form.broker ? { broker: form.broker } : {}), ewayBillNumber: form.ewayBillNumber.trim(), ewayBillExpiresAt: form.ewayBillExpiresAt ? localTimestamp(form.ewayBillExpiresAt, '23:59', true) : undefined, ...(form.loadDate ? { loadDate: form.loadDate } : {}) };
        const createdLoad = await loadService.create(data);
        showToast('Load entry created successfully.', 'success'); setForm(EMPTY); setErrors({}); onClose(); onCreated?.(createdLoad);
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
              <CityAutocomplete id="load-entry-from" label="From" required value={form.from} onChange={(value) => set('from', value)} error={errors.from} />
              <CityAutocomplete id="load-entry-to" label="To" required value={form.to} onChange={(value) => set('to', value)} error={errors.to} />
              <FormInput id="load-entry-lr" label="LR Number" required value={form.lrNumber} onChange={(event) => set('lrNumber', event.target.value)} error={errors.lrNumber} />
              <FormInput id="load-entry-memo" label="Memo Number" value={form.memoNumber} onChange={(event) => set('memoNumber', event.target.value)} placeholder="e.g. VHE/26-27/145" />
              <FormInput id="load-entry-packages" label="Package Quantity" type="number" min="0" value={form.packageQuantity} onChange={(event) => set('packageQuantity', event.target.value)} error={errors.packageQuantity} />
              <div className="min-w-0"><label htmlFor="load-entry-weight" className="form-label">Weight</label><div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2"><input id="load-entry-weight" className={`form-input min-w-0 ${errors.weight ? 'border-red-400' : ''}`} type="number" min="0" step="any" value={form.weight} onChange={(event) => set('weight', event.target.value)} aria-label="Weight" /><select id="load-entry-unit" className="form-select min-w-0 px-2" aria-label="Weight Unit" value={form.weightUnit} onChange={(event) => set('weightUnit', event.target.value)}><option value="KG">KG</option><option value="MT">MT</option></select></div>{errors.weight && <p className="mt-1 text-xs text-red-500">{errors.weight}</p>}</div>
            </div>
          </section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold text-slate-800">Consignor &amp; Loading</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <PartyPicker label="Consignor" kind="party" value={form.consignor} onChange={(value) => set('consignor', value)} error={errors.consignor || errors.consignorDuplicate} allowNew={!editing} mode={partyModes.consignor} onModeChange={(mode) => setPartyMode('consignor', mode)} draft={partyDrafts.consignor} onDraftChange={(field, value) => setPartyDraft('consignor', field, value)} draftErrors={errors.consignorDraft} duplicateCheck={partyDuplicateChecks.consignor} onCheckDuplicate={() => checkPartyDuplicates('consignor')} onUseExisting={(candidate) => useExistingParty('consignor', candidate)} />
            <CityAutocomplete id="load-entry-loading" label="Loading Point" placeholder="e.g. Bhiwandi Godown" value={form.loadingPoint} onChange={(value) => set('loadingPoint', value)} minChars={2} />
          </div></section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold text-slate-800">Consignee &amp; Unloading</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <PartyPicker label="Consignee" kind="party" value={form.consignee} onChange={(value) => set('consignee', value)} error={errors.consignee || errors.consigneeDuplicate} allowNew={!editing} mode={partyModes.consignee} onModeChange={(mode) => setPartyMode('consignee', mode)} draft={partyDrafts.consignee} onDraftChange={(field, value) => setPartyDraft('consignee', field, value)} draftErrors={errors.consigneeDraft} duplicateCheck={partyDuplicateChecks.consignee} onCheckDuplicate={() => checkPartyDuplicates('consignee')} onUseExisting={(candidate) => useExistingParty('consignee', candidate)} />
            <CityAutocomplete id="load-entry-unloading" label="Unloading Point" placeholder="e.g. Bangalore" value={form.unloadingPoint} onChange={(value) => set('unloadingPoint', value)} minChars={2} />
          </div></section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold text-slate-800">Vehicle Details</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormInput id="load-entry-vehicle" label="Vehicle Number" placeholder="KA-10-A-6789" value={form.vehicleNumber} onChange={(event) => set('vehicleNumber', event.target.value)} error={errors.vehicleNumber} />
            <FormInput id="load-entry-driver" label="Driver Mobile" type="tel" inputMode="tel" value={form.driverMobile} onChange={(event) => set('driverMobile', event.target.value)} error={errors.driverMobile} />
          </div></section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><div className="flex items-baseline justify-between"><h3 className="text-sm font-semibold text-slate-800">Broker</h3><span className="text-xs text-slate-500">Optional</span></div>
            <div role="group" aria-label="Broker selection mode" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button type="button" aria-pressed={form.brokerMode === 'existing'} onClick={() => setBrokerMode('existing')} className={`min-h-10 rounded-lg border px-3 py-2 text-sm font-semibold ${form.brokerMode === 'existing' ? 'border-navy-600 bg-navy-50 text-navy-800' : 'border-slate-200 text-slate-600'}`}>Existing</button>
              <button type="button" aria-pressed={form.brokerMode === 'custom'} onClick={() => setBrokerMode('custom')} className={`min-h-10 rounded-lg border px-3 py-2 text-sm font-semibold ${form.brokerMode === 'custom' ? 'border-navy-600 bg-navy-50 text-navy-800' : 'border-slate-200 text-slate-600'}`}>Custom Broker</button>
              <button type="button" aria-pressed={form.brokerMode === 'none'} onClick={() => setBrokerMode('none')} className={`min-h-10 rounded-lg border px-3 py-2 text-sm font-semibold ${form.brokerMode === 'none' ? 'border-navy-600 bg-navy-50 text-navy-800' : 'border-slate-200 text-slate-600'}`}>No Broker</button>
            </div>
            {form.brokerMode === 'existing' && <div className="max-w-2xl"><PartyPicker label="Existing Broker" kind="broker" value={{ party: form.broker, name: form.brokerName }} onChange={(value) => { set('broker', value.party); set('brokerName', value.name || ''); }} /></div>}
            {form.brokerMode === 'custom' && <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-3">
              <FormInput id="load-custom-broker-name" label="Broker Name" required value={form.customBroker.name} onChange={(event) => { set('customBroker', { ...form.customBroker, name: event.target.value }); setErrors((current) => ({ ...current, customBrokerName: undefined })); }} error={errors.customBrokerName} />
              <FormInput id="load-custom-broker-mobile" label="Broker Contact" type="tel" inputMode="tel" value={form.customBroker.mobile} onChange={(event) => set('customBroker', { ...form.customBroker, mobile: event.target.value })} />
              <FormInput id="load-custom-broker-company" label="Company Name (Optional)" value={form.customBroker.companyName} onChange={(event) => set('customBroker', { ...form.customBroker, companyName: event.target.value })} />
            </div>}
            {form.brokerMode === 'none' && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">No Broker will be linked to this Load.</p>}
          </section>
          <section className="space-y-3 border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold text-slate-800">E-Way Bill &amp; Load Date</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormInput id="load-entry-eway" label="E-Way Bill Number" value={form.ewayBillNumber} onChange={(event) => set('ewayBillNumber', event.target.value)} />
            <FormInput id="load-entry-eway-expiry" label="E-Way Bill Expiry" type="date" value={form.ewayBillExpiresAt} onChange={(event) => set('ewayBillExpiresAt', event.target.value)} />
            {!editing && <FormInput id="load-entry-date" label="Load Date" type="date" value={form.loadDate} onChange={(event) => set('loadDate', event.target.value)} />}
          </div></section>
        </div>
        <div className="load-form-footer sticky bottom-0 z-10 flex justify-end gap-2 border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur"><SecondaryButton type="button" onClick={onClose} disabled={saving}>Cancel</SecondaryButton><PrimaryButton type="submit" disabled={saving}>{saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : editing ? 'Save Changes' : 'Create Load'}</PrimaryButton></div>
      </form>
    </Modal>
  );
}
