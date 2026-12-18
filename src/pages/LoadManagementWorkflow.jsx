import React, { useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, Download, Edit3, Eye, Loader2, MessageCircle, Package, PhoneCall, Printer, RefreshCw, Search } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import LoadPrintSheet from '../components/LoadPrintSheet';
import { FormInput } from '../components/FormFields';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import { ToastContext } from '../layouts/AppLayout';
import { useAuth } from '../context/AuthContext';
import { loadService } from '../services/loadService';
import { brokerService } from '../services/brokerService';
import { isAndroid, openWhatsApp } from '../services/platform.mjs';
import { downloadLoadPdf } from '../services/loadPdfService.mjs';
import { buildLoadWhatsAppShare } from '../utils/loadWhatsApp.mjs';
import { driverTelUri } from '../utils/driverPhone.mjs';
import { canMarkLoadDelivered, indiaDateDefault, loadRegisterStatus, loadStatusPresentation } from '../utils/loadWorkflow.mjs';
import { MAX_LOAD_REMARK_LENGTH, newestFirstRemarks, validateLoadRemark } from '../utils/loadRemarks.mjs';
import { formatIndiaDate, getEwayBillState } from '../utils/ewayBill.mjs';
import LoadEntryForm from '../components/LoadEntryForm';
import { brokerAssignmentPayload, brokerModeFromLoad } from '../utils/loadBrokerAssignment.mjs';
import { loadCreatedTargetId } from '../utils/loadCreatedTarget.mjs';

const indiaDateTime = (value) => formatIndiaDate(value, { dateStyle: 'medium', timeStyle: 'short' });
const indiaDate = (value) => formatIndiaDate(value, { dateStyle: 'medium' });

function LoadStatusBadge({ status }) {
  const presentation = loadStatusPresentation(status);
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${presentation.badgeClass}`}>{presentation.label}</span>;
}

function EwayBadge({ load }) {
  const state = getEwayBillState(load.ewayBillNumber, load.ewayBillExpiresAt);
  if (state.state === 'not_added') return <span className="text-slate-400">—</span>;
  const tones = { neutral: 'bg-slate-100 text-slate-600', success: 'bg-emerald-50 text-emerald-700', warning: 'bg-amber-50 text-amber-800', danger: 'bg-rose-50 text-rose-700' };
  return <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${tones[state.tone]}`} title={load.ewayBillExpiresAt ? `Expires ${formatIndiaDate(load.ewayBillExpiresAt)}` : state.label}>{state.label}</span>;
}

function TransitionDialog({ load, onClose, onComplete, toast }) {
  const next = load.status === 'pending_loading' ? 'loaded' : load.status === 'loaded' ? 'in_transit' : 'completed';
  const isDelivery = next === 'completed';
  const [date, setDate] = useState(() => indiaDateDefault());
  const [saving, setSaving] = useState(false);
  const submitLock = useRef(false);
  async function submit(event) {
    event.preventDefault(); if (submitLock.current || (isDelivery && !date)) return; submitLock.current = true; setSaving(true);
    try {
      const response = isDelivery
        ? await loadService.markDelivered(load._id || load.id, date)
        : await loadService.setStatus(load._id || load.id, next);
      toast(isDelivery ? 'Load marked as delivered.' : next === 'in_transit' ? 'Load is now in transit.' : 'Load marked as loaded.', 'success'); onComplete(response);
    } catch (error) {
      toast(error.status === 409 ? 'This load was already delivered or changed by another user. Latest details have been refreshed.' : (error.message || 'Unable to update load.'), 'error');
      if (error.status === 409) onComplete();
    } finally { submitLock.current = false; setSaving(false); }
  }
  return <Modal isOpen title={isDelivery ? 'Mark as Delivered' : next === 'loaded' ? 'Mark Loaded' : 'Mark In Transit'} onClose={saving ? () => {} : onClose} size="sm"><form onSubmit={submit} className="p-5 space-y-4">{isDelivery ? <FormInput id="transition-delivery-date" label="Delivery Date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required /> : <p className="text-sm text-slate-600">{next === 'loaded' ? 'Confirm that loading is complete.' : 'Confirm that this load has entered transit.'}</p>}<div className="flex flex-wrap justify-end gap-2"><SecondaryButton type="button" onClick={onClose} disabled={saving}>Cancel</SecondaryButton><PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving…' : isDelivery ? 'Mark as Delivered' : 'Confirm'}</PrimaryButton></div></form></Modal>;
}

function BrokerAssignmentDialog({ load, onClose, onSaved, toast }) {
  const snapshot = load.brokerSnapshot || {};
  const initialMode = brokerModeFromLoad(load);
  const brokerReference = load.broker || snapshot.broker || '';
  const initialBrokerId = brokerReference && typeof brokerReference === 'object' ? (brokerReference._id || brokerReference.id || '') : brokerReference;
  const [mode, setMode] = useState(initialMode);
  const [brokerId, setBrokerId] = useState(initialBrokerId ? String(initialBrokerId) : '');
  const [brokerLabel, setBrokerLabel] = useState(snapshot.companyName || snapshot.name || 'Saved Broker');
  const [draft, setDraft] = useState({ name: snapshot.name || '', companyName: snapshot.companyName || '', mobile: snapshot.mobile || '' });
  const [query, setQuery] = useState(''); const [results, setResults] = useState([]); const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  const searchRequest = useRef(0); const saveLock = useRef(false);

  useEffect(() => {
    const term = query.trim(); const requestId = ++searchRequest.current;
    if (mode !== 'existing' || term.length < 2) { setResults([]); setSearching(false); return; }
    const timer = setTimeout(() => {
      setSearching(true);
      brokerService.list({ q: term, page: 1, limit: 8 })
        .then((data) => { if (requestId === searchRequest.current) setResults(data.brokers || []); })
        .catch(() => { if (requestId === searchRequest.current) setResults([]); })
        .finally(() => { if (requestId === searchRequest.current) setSearching(false); });
    }, 180);
    return () => clearTimeout(timer);
  }, [mode, query]);

  function chooseMode(nextMode) { setMode(nextMode); setError(''); if (nextMode !== 'existing') { setBrokerId(''); setBrokerLabel(''); } }
  function chooseBroker(item) {
    setBrokerId(String(item._id || item.id || ''));
    setBrokerLabel(item.companyName || item.name || 'Saved Broker');
    setQuery(''); setResults([]); setError('');
  }
  async function submit(event) {
    event.preventDefault();
    if (saveLock.current) return;
    const result = brokerAssignmentPayload(mode, { brokerId, customBroker: draft });
    if (result.error) { setError(result.error); return; }
    saveLock.current = true; setSaving(true); setError('');
    try {
      const updated = await loadService.update(load._id || load.id, result.payload);
      toast('Load Broker updated successfully.', 'success');
      onSaved(updated);
    } catch (requestError) {
      setError(requestError.message || 'Unable to update the Load Broker.');
      toast(requestError.message || 'Unable to update the Load Broker.', 'error');
    } finally { saveLock.current = false; setSaving(false); }
  }

  const modeButton = (value, label) => <button type="button" aria-pressed={mode === value} onClick={() => chooseMode(value)} disabled={saving} className={`min-h-10 rounded-lg border px-3 py-2 text-xs font-semibold ${mode === value ? 'border-navy-600 bg-navy-50 text-navy-800' : 'border-slate-200 text-slate-600'}`}>{label}</button>;
  return <Modal isOpen title="Manage Load Broker" onClose={saving ? () => {} : onClose} size="md"><form onSubmit={submit} className="space-y-4 p-5">
    <p className="text-sm text-slate-600">Choose a saved Broker, keep custom details on this Load, or remove the Broker.</p>
    <div role="group" aria-label="Load Broker mode" className="grid grid-cols-3 gap-2">{modeButton('existing', 'Existing Broker')}{modeButton('custom', 'Custom Broker')}{modeButton('none', 'No Broker')}</div>
    {mode === 'existing' && <div className="space-y-2">
      {brokerId && <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm"><span className="truncate text-emerald-800">Selected: {brokerLabel}</span><button type="button" className="text-xs font-semibold text-emerald-800 underline" onClick={() => { setBrokerId(''); setBrokerLabel(''); }}>Choose another</button></div>}
      {!brokerId && <><label htmlFor="load-broker-search" className="form-label">Search Broker Management</label><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input id="load-broker-search" className="form-input w-full pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Type Broker or company name" />{searching && <span role="status" className="sr-only">Searching</span>}</div>{results.length > 0 && <div className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-white">{results.map((item) => <button key={item._id || item.id} type="button" onClick={() => chooseBroker(item)} className="block w-full border-b border-slate-100 px-3 py-2 text-left last:border-0 hover:bg-slate-50"><span className="block text-sm font-medium text-slate-800">{item.companyName || item.name}</span><span className="block text-xs text-slate-500">{[item.contactPerson, item.mobile, item.city].filter(Boolean).join(' · ')}</span></button>)}</div>}</>}
    </div>}
    {mode === 'custom' && <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
      <FormInput id="load-details-custom-broker-name" label="Broker Name" required value={draft.name} error={error && !draft.name.trim() ? error : ''} onChange={(event) => { setDraft((current) => ({ ...current, name: event.target.value })); setError(''); }} />
      <FormInput id="load-details-custom-broker-contact" label="Contact" type="tel" inputMode="tel" value={draft.mobile} onChange={(event) => setDraft((current) => ({ ...current, mobile: event.target.value }))} />
      <FormInput id="load-details-custom-broker-company" label="Company Name (Optional)" value={draft.companyName} onChange={(event) => setDraft((current) => ({ ...current, companyName: event.target.value }))} className="sm:col-span-2" />
    </div>}
    {mode === 'none' && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Saving will remove the Broker from this Load.</p>}
    {error && !(mode === 'custom' && !draft.name.trim()) && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    <div className="flex justify-end gap-2 border-t border-slate-100 pt-3"><SecondaryButton type="button" onClick={onClose} disabled={saving}>Cancel</SecondaryButton><PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save Broker'}</PrimaryButton></div>
  </form></Modal>;
}

function LoadDetails({ load, isAdmin, onEdit, onManageBroker, onTransition, onPdf, onPrint, onShare, onRemarkAdded, toast, downloading }) {
  const [remarkText, setRemarkText] = useState('');
  const [savingRemark, setSavingRemark] = useState(false);
  const remarkSubmitLock = useRef(false);
  const broker = load.brokerSnapshot || {};
  const brokerMode = brokerModeFromLoad(load);
  const transitionAction = load.status === 'pending_loading' ? 'Mark Loaded' : load.status === 'loaded' ? 'Mark In Transit' : canMarkLoadDelivered(load) ? 'Mark as Delivered' : null;
  const ewayState = getEwayBillState(load.ewayBillNumber, load.ewayBillExpiresAt);
  const detail = (label, value) => <div className="min-w-0"><b className="text-slate-500">{label}</b><p className="break-words">{value || '—'}</p></div>;
  const remarkError = validateLoadRemark(remarkText);
  const displayedRemarks = newestFirstRemarks(load.remarks);

  async function submitRemark(event) {
    event.preventDefault();
    if (remarkSubmitLock.current || remarkError) return;
    remarkSubmitLock.current = true;
    setSavingRemark(true);
    try {
      const updatedLoad = await loadService.addRemark(load._id || load.id, remarkText);
      onRemarkAdded(updatedLoad);
      setRemarkText('');
      toast('Load update added successfully.', 'success');
    } catch (error) {
      toast(error.message || 'Unable to add the Load update. Please try again.', 'error');
    } finally {
      remarkSubmitLock.current = false;
      setSavingRemark(false);
    }
  }
  return <div className="p-5 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
    <div><p className="text-xs text-slate-500">Route</p><p className="font-semibold break-words">{load.from || '—'} → {load.to || '—'}</p><p className="text-sm text-slate-600">LR: <strong>{load.lrNumber || '—'}</strong></p>{load.memoNumber != null && String(load.memoNumber).trim() !== '' && <p className="text-sm text-slate-600">Memo No.: <strong className="break-all">{String(load.memoNumber)}</strong></p>}</div>
      <div className="load-detail-actions flex flex-wrap gap-2">
        {isAdmin && <SecondaryButton onClick={() => onEdit(load)}><Edit3 className="w-4 h-4" /> Edit Load</SecondaryButton>}
        {transitionAction && <PrimaryButton onClick={() => onTransition(load)}>{transitionAction}</PrimaryButton>}
        <DriverCallLink number={load.driverMobile} />
        <SecondaryButton onClick={() => onPdf(load)} disabled={downloading}><Download className="w-4 h-4" /> {downloading ? 'Preparing…' : 'Download PDF'}</SecondaryButton>
        <SecondaryButton onClick={onPrint}><Printer className="w-4 h-4" /> Print</SecondaryButton>
        <SecondaryButton onClick={() => onShare(load)}><MessageCircle className="w-4 h-4" /> Share on WhatsApp</SecondaryButton>
      </div>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3 text-sm">
      <div><b className="text-slate-500">Status</b><p className="mt-1"><LoadStatusBadge status={load.status} /></p></div>{detail('Packages', load.packageQuantity == null ? '—' : `${load.packageQuantity} packages`)}
      {detail('Weight', load.weight == null ? '—' : `${load.weight} ${load.weightUnit || ''}`)}{detail('Consignor', load.consignor?.name)}
      {detail('Loading Point', load.loadingPoint)}{detail('Consignee', load.consignee?.name)}{detail('Unloading Point', load.unloadingPoint)}
      {detail('Vehicle Number', load.vehicleNumber)}{detail('Driver Mobile', load.driverMobile)}
      <div className="flex min-w-0 items-end justify-between gap-2">{detail('Broker Name', broker.name || broker.companyName)}{isAdmin && <SecondaryButton type="button" className="min-h-9 shrink-0 px-2 text-xs" onClick={() => onManageBroker(load)}>{brokerMode === 'none' ? 'Add Broker' : brokerMode === 'custom' ? 'Edit Broker' : 'Change Broker'}</SecondaryButton>}</div>{detail('Broker Company', broker.companyName)}{detail('Broker Contact', broker.mobile)}
      {detail('E-Way Bill Number', load.ewayBillNumber || 'Not Added')}
      <div><b className="text-slate-500">E-Way Validity</b><p className="mt-1"><EwayBadge load={load} />{load.ewayBillExpiresAt && <span className="ml-2 text-slate-500">{formatIndiaDate(load.ewayBillExpiresAt)}</span>}</p></div>
      {load.loadedAt && detail('Load Date', indiaDate(load.loadedAt))}{load.unloadedAt && detail('Delivery Date', indiaDate(load.unloadedAt))}
    </div>
    <section><h3 className="font-semibold border-b pb-2">Activity / History</h3>{load.history?.length ? <div className="mt-2 space-y-2">{load.history.map((item) => <p key={item._id || item.at} className="text-xs text-slate-600">{String(item.event || 'Activity').replaceAll('_', ' ')} by {item.displayName || item.accountType || 'System'} · {indiaDateTime(item.at)}</p>)}</div> : <p className="text-xs text-slate-500 mt-2">No activity history available.</p>}</section>
    <section aria-labelledby="load-remarks-heading" className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="mb-3 border-b border-slate-200 pb-3">
        <h3 id="load-remarks-heading" className="font-semibold text-slate-800">Load Updates / Remarks</h3>
        <p className="mt-1 text-xs text-slate-500">Operational notes are saved with the Load record.</p>
      </div>
      <form onSubmit={submitRemark} className="space-y-2">
        <label htmlFor="load-remark-text" className="block text-sm font-medium text-slate-700">Add an update</label>
        <textarea
          id="load-remark-text"
          value={remarkText}
          onChange={(event) => setRemarkText(event.target.value)}
          maxLength={MAX_LOAD_REMARK_LENGTH}
          rows={3}
          placeholder="Add location, unloading, party or other operational update..."
          aria-describedby="load-remark-count"
          className="w-full min-w-0 max-w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-200"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span id="load-remark-count" className="text-xs text-slate-500">{remarkText.length}/{MAX_LOAD_REMARK_LENGTH}</span>
          <PrimaryButton type="submit" disabled={savingRemark || Boolean(remarkError)} className="min-h-11">{savingRemark ? 'Adding…' : 'Add Update'}</PrimaryButton>
        </div>
        {remarkText.length > 0 && remarkError && <p role="alert" className="text-xs text-rose-600">{remarkError}</p>}
      </form>
      <div className="mt-4 space-y-3" aria-live="polite">
        {displayedRemarks.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-4 text-sm text-slate-500">No load updates added yet.</p> : displayedRemarks.map((remark) => {
          const role = remark.accountType === 'admin' ? 'Admin' : remark.accountType === 'employee' ? 'Employee' : '';
          const actor = remark.displayName || (role || 'Team member');
          return <article key={remark._id || `${remark.createdAt}-${remark.text}`} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
            <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{remark.text}</p>
            <p className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-xs text-slate-500"><span className="break-words font-medium text-slate-700">{actor}</span>{role && <span>· {role}</span>}<span>· {indiaDateTime(remark.createdAt)}</span></p>
          </article>;
        })}
      </div>
    </section>
    <LoadPrintSheet load={load} />
  </div>;
}

function AttentionCard({ title, value, icon: Icon, tone, active, onClick }) {
  const colors = { amber: 'bg-amber-50 text-amber-700', rose: 'bg-rose-50 text-rose-700', blue: 'bg-blue-50 text-blue-700' };
  return <button type="button" aria-pressed={active} onClick={onClick} className={`card flex min-w-0 items-center gap-3 p-4 text-left transition hover:shadow-md ${active ? 'ring-2 ring-navy-500' : ''}`}>
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${colors[tone]}`}><Icon className="h-5 w-5" /></span>
    <span className="min-w-0"><span className="block truncate text-xs text-slate-500">{title}</span><strong className="text-xl text-slate-800">{value ?? '—'}</strong></span>
  </button>;
}

function DriverCallLink({ number }) {
  const href = driverTelUri(number);
  if (!isAndroid || !href) return null;
  return <a href={href} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800" aria-label="Call Driver">
    <PhoneCall className="h-4 w-4" aria-hidden="true" /> Call Driver
  </a>;
}

export default function LoadManagementWorkflow() {
  const toast = useContext(ToastContext); const { accountType } = useAuth(); const isAdmin = accountType === 'admin';
  const [loads, setLoads] = useState([]); const [selected, setSelected] = useState(null); const [transition, setTransition] = useState(null); const [brokerEditorLoad, setBrokerEditorLoad] = useState(null);
  const [createdLoadId, setCreatedLoadId] = useState('');
  const [entry, setEntry] = useState(false); const [editLoad, setEditLoad] = useState(null); const [share, setShare] = useState(null);
  const [registerView, setRegisterView] = useState('active');
  const [search, setSearch] = useState(''); const [ewayFilter, setEwayFilter] = useState(''); const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0); const [pages, setPages] = useState(1); const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true); const [downloading, setDownloading] = useState(false); const [error, setError] = useState(''); const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let live = true;
    loadService.stats().then((data) => live && setStats(data)).catch(() => {});
    return () => { live = false; };
  }, [refresh]);

  useEffect(() => {
    let live = true; setLoading(true); setError('');
    loadService.list({ page, limit: 25, q: search || undefined, status: loadRegisterStatus(registerView), ewayStatus: registerView === 'active' ? ewayFilter || undefined : undefined })
      .then((data) => { if (live) { setLoads(data.results || []); setTotal(data.total || 0); setPages(data.pages || 1); } })
      .catch((err) => live && setError(err.message || 'Unable to load records'))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [search, ewayFilter, page, refresh, registerView]);

  async function refreshDetails() {
    if (selected) {
      try { setSelected(await loadService.getById(selected._id || selected.id)); }
      catch (err) { toast(err.message || 'Unable to refresh Load details.', 'error'); }
    }
    setRefresh((value) => value + 1);
  }

  async function handlePdf(load) {
    if (downloading) return; setDownloading(true);
    try { const result = await downloadLoadPdf(load); if (result) toast(result, 'success'); }
    catch (err) { toast(err.message || 'Unable to create Load PDF.', 'error'); }
    finally { setDownloading(false); }
  }

  function startShare(load) { setShare(buildLoadWhatsAppShare(load)); }
  async function confirmShare() {
    if (!share) return;
    try { await openWhatsApp(share.url); setShare(null); toast('WhatsApp opened. Review the message and send it there.', 'success'); }
    catch (err) { toast(err.message || 'Could not open WhatsApp.', 'error'); }
  }

  function toggleEwayFilter(value) { setPage(1); setEwayFilter((current) => current === value ? '' : value); }
  function switchRegisterView(view) { setRegisterView(view); setPage(1); setEwayFilter(''); }
  function openLoad(load) { loadService.getById(load._id || load.id).then(setSelected).catch((err) => toast(err.message || 'Unable to open Load.', 'error')); }
  function rememberCreatedLoad(load) { setCreatedLoadId(loadCreatedTargetId(load)); setRefresh((value) => value + 1); }

  const deliveredView = registerView === 'delivered';
  const columns = deliveredView
    ? ['LR No.', 'Route', 'Consignor', 'Consignee', 'Vehicle No.', 'Driver / Contact', 'Broker', 'Load Date', 'Delivery Date', 'Action']
    : ['LR', 'Route', 'Vehicle', 'Status', 'E-Way Bill', 'Loaded', 'Action'];

  return <div className="max-w-[1400px] mx-auto">
    <PageHeader title="LR / Load Management" subtitle="Operational consignment workflow" actions={<PrimaryButton onClick={() => { setCreatedLoadId(''); setEntry(true); }}><Package className="w-4 h-4" /> New Load Entry</PrimaryButton>} />
    {createdLoadId && <div role="status" className="mb-4 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm font-medium text-emerald-800">Load created successfully.</p><SecondaryButton className="min-h-11 w-full sm:w-auto" onClick={() => openLoad({ _id: createdLoadId })}>View Load</SecondaryButton></div>}
    {!deliveredView && <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
      <AttentionCard title="E-Way Expiring Soon · 48h" value={stats.ewayExpiringSoon} icon={CalendarClock} tone="amber" active={ewayFilter === 'expiringSoon'} onClick={() => toggleEwayFilter('expiringSoon')} />
      <AttentionCard title="E-Way Expires Today" value={stats.ewayExpiresToday} icon={AlertTriangle} tone="amber" active={ewayFilter === 'expiresToday'} onClick={() => toggleEwayFilter('expiresToday')} />
      <AttentionCard title="Expired E-Way Bills" value={stats.ewayExpired} icon={AlertTriangle} tone="rose" active={ewayFilter === 'expired'} onClick={() => toggleEwayFilter('expired')} />
    </div>}
    <div role="tablist" aria-label="Load register views" className="card mb-4 flex gap-2 p-2">
      <button type="button" role="tab" aria-selected={!deliveredView} onClick={() => switchRegisterView('active')} className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-medium ${!deliveredView ? 'bg-navy-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>Active Loads</button>
      <button type="button" role="tab" aria-selected={deliveredView} onClick={() => switchRegisterView('delivered')} className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-medium ${deliveredView ? 'bg-navy-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>Delivered Register</button>
    </div>
    <div className="card p-4 mb-5"><FormInput id="load-search-workflow" label={deliveredView ? 'Search delivered LR, memo, route, vehicle, party or broker' : 'Search LR, memo, route, vehicle or broker'} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />{ewayFilter && !deliveredView && <button type="button" className="mt-3 text-sm text-navy-700 underline" onClick={() => toggleEwayFilter(ewayFilter)}>Clear E-Way filter</button>}</div>
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3"><h2 className="text-sm font-semibold text-slate-700">{deliveredView ? 'Delivered Register' : 'Active Loads'}</h2><span className="text-xs text-slate-500">{total} record{total === 1 ? '' : 's'}</span></div>
      {loading ? <div role="status" className="p-10 text-center"><Loader2 className="animate-spin mx-auto" /></div> : error ? <div className="p-8 text-center text-rose-600">{error}<br /><SecondaryButton onClick={() => setRefresh((value) => value + 1)}><RefreshCw className="w-4 h-4" /> Retry</SecondaryButton></div> : loads.length === 0 ? <div className="p-10 text-center text-sm text-slate-500">No loads match this search or filter.</div> : <div className="overflow-x-auto">
      <table className="mobile-table w-full" aria-label={deliveredView ? 'Delivered Register' : 'Active Loads'}><thead><tr>{columns.map((label) => <th className="table-header whitespace-nowrap" key={label}>{label}</th>)}</tr></thead><tbody>{loads.map((load) => <tr key={load._id || load.id} className={loadStatusPresentation(load.status).rowClass}>
        <td data-label={deliveredView ? 'LR No.' : 'LR'} className={`table-cell table-card-title font-semibold break-words border-l-4 ${load.status === 'pending_loading' ? 'border-l-slate-400' : load.status === 'loaded' ? 'border-l-blue-500' : load.status === 'in_transit' ? 'border-l-orange-500' : load.status === 'completed' ? 'border-l-emerald-500' : 'border-l-transparent'}`}><span className="block">{load.lrNumber || '—'}</span>{load.memoNumber != null && String(load.memoNumber).trim() !== '' && <span className="mt-1 block break-all text-xs font-normal text-slate-500">Memo: {String(load.memoNumber)}</span>}</td>
        <td data-label="Route" className="table-cell break-words">{load.from || '—'} → {load.to || '—'}</td>
        {deliveredView ? <>
          <td data-label="Consignor" className="table-cell break-words">{load.consignor?.name || '—'}</td>
          <td data-label="Consignee" className="table-cell break-words">{load.consignee?.name || '—'}</td>
          <td data-label="Vehicle No." className="table-cell break-words">{load.vehicleNumber || '—'}</td>
          <td data-label="Driver / Contact" className="table-cell break-words">{load.driverMobile || '—'}</td>
          <td data-label="Broker" className="table-cell break-words">{load.brokerSnapshot?.companyName || load.brokerSnapshot?.name || '—'}</td>
          <td data-label="Load Date" className="table-cell text-xs">{load.loadedAt ? indiaDate(load.loadedAt) : '—'}</td>
          <td data-label="Delivery Date" className="table-cell text-xs">{load.unloadedAt ? indiaDate(load.unloadedAt) : '—'}</td>
        </> : <>
          <td data-label="Vehicle" className="table-cell break-words">{load.vehicleNumber || '—'}</td>
          <td data-label="Status" className="table-cell"><LoadStatusBadge status={load.status} /></td>
          <td data-label="E-Way Bill" className="table-cell"><span className="block max-w-48 truncate" title={load.ewayBillNumber || ''}>{load.ewayBillNumber || '—'}</span><EwayBadge load={load} /></td>
          <td data-label="Load Date" className="table-cell text-xs whitespace-nowrap">{load.loadedAt ? indiaDate(load.loadedAt) : '—'}</td>
        </>}
        <td data-label="Action" className="table-cell table-card-actions"><div className="flex flex-wrap gap-2"><SecondaryButton onClick={() => openLoad(load)}><Eye className="w-4 h-4" /> View</SecondaryButton><DriverCallLink number={load.driverMobile} />{!deliveredView && canMarkLoadDelivered(load) && <PrimaryButton onClick={() => setTransition(load)} className="min-h-10 px-3">Delivery</PrimaryButton>}</div></td>
      </tr>)}</tbody></table></div>}
      {!loading && !error && total > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3"><span className="text-xs text-slate-500">Page {page} of {pages}</span><div className="flex gap-2"><SecondaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft className="w-4 h-4" /> Previous</SecondaryButton><SecondaryButton disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next <ChevronRight className="w-4 h-4" /></SecondaryButton></div></div>}
    </div>
    <Modal isOpen={Boolean(selected)} title={selected ? `Load ${selected.lrNumber}` : 'Load Details'} onClose={() => setSelected(null)} size="lg">{selected && <LoadDetails load={selected} isAdmin={isAdmin} onEdit={setEditLoad} onManageBroker={setBrokerEditorLoad} onTransition={setTransition} onPdf={handlePdf} onPrint={() => window.print()} onShare={startShare} onRemarkAdded={setSelected} toast={toast} downloading={downloading} />}</Modal>
    {transition && <TransitionDialog load={transition} toast={toast} onClose={() => setTransition(null)} onComplete={async () => { setTransition(null); await refreshDetails(); }} />}
    <LoadEntryForm isOpen={entry} onClose={() => setEntry(false)} onCreateStarted={() => setCreatedLoadId('')} onCreated={rememberCreatedLoad} showToast={toast} />
    {isAdmin && <LoadEntryForm isOpen={Boolean(editLoad)} load={editLoad} onClose={() => setEditLoad(null)} onUpdated={refreshDetails} showToast={toast} />}
    {isAdmin && brokerEditorLoad && <BrokerAssignmentDialog key={brokerEditorLoad._id || brokerEditorLoad.id} load={brokerEditorLoad} onClose={() => setBrokerEditorLoad(null)} onSaved={(updated) => { setBrokerEditorLoad(null); setSelected(updated); setRefresh((value) => value + 1); }} toast={toast} />}
    <Modal isOpen={Boolean(share)} title="WhatsApp Click-to-Chat" onClose={() => setShare(null)} size="md">{share && <div className="p-5 space-y-4"><p className="text-sm text-slate-600">Recipient: <strong>{share.recipient}</strong>. Review the message, then continue to WhatsApp and send it yourself.</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm font-sans text-slate-800">{share.message}</pre><div className="flex justify-end gap-2"><SecondaryButton onClick={() => setShare(null)}>Cancel</SecondaryButton><PrimaryButton onClick={confirmShare}><MessageCircle className="w-4 h-4" /> Open WhatsApp</PrimaryButton></div></div>}</Modal>
  </div>;
}
