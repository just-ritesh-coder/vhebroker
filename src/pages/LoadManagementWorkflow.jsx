import React, { useContext, useEffect, useState } from 'react';
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, Download, Edit3, Eye, Loader2, MessageCircle, Package, Printer, RefreshCw } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import LoadPrintSheet from '../components/LoadPrintSheet';
import { FormInput } from '../components/FormFields';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import { ToastContext } from '../layouts/AppLayout';
import { useAuth } from '../context/AuthContext';
import { loadService } from '../services/loadService';
import { openWhatsApp } from '../services/platform.mjs';
import { downloadLoadPdf } from '../services/loadPdfService.mjs';
import { buildLoadWhatsAppShare } from '../utils/loadWhatsApp.mjs';
import { formatIndiaDate, getEwayBillState } from '../utils/ewayBill.mjs';
import LoadEntryForm from '../components/LoadEntryForm';

const LABELS = { pending_loading: 'Pending Loading', loaded: 'Loaded', in_transit: 'In Transit', completed: 'Completed' };
const indiaDateTime = (value) => formatIndiaDate(value, { dateStyle: 'medium', timeStyle: 'short' });
const stamp = (date, time) => `${date}T${time}:00+05:30`;

function LoadStatusBadge({ status }) {
  const tones = { pending_loading: 'bg-amber-50 text-amber-700', loaded: 'bg-blue-50 text-blue-700', in_transit: 'bg-indigo-50 text-indigo-700', completed: 'bg-emerald-50 text-emerald-700' };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${tones[status] || 'bg-slate-100 text-slate-600'}`}>{LABELS[status] || status || 'Unknown'}</span>;
}

function EwayBadge({ load }) {
  const state = getEwayBillState(load.ewayBillNumber, load.ewayBillExpiresAt);
  if (state.state === 'not_added') return <span className="text-slate-400">—</span>;
  const tones = { neutral: 'bg-slate-100 text-slate-600', success: 'bg-emerald-50 text-emerald-700', warning: 'bg-amber-50 text-amber-800', danger: 'bg-rose-50 text-rose-700' };
  return <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${tones[state.tone]}`} title={load.ewayBillExpiresAt ? `Expires ${formatIndiaDate(load.ewayBillExpiresAt)}` : state.label}>{state.label}</span>;
}

function TransitionDialog({ load, onClose, onComplete, toast }) {
  const next = load.status === 'pending_loading' ? 'loaded' : load.status === 'loaded' ? 'in_transit' : 'completed';
  const needsTime = next !== 'in_transit'; const now = new Date();
  const [date, setDate] = useState(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now));
  const [time, setTime] = useState(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(now));
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault(); if (saving || (needsTime && (!date || !time))) return; setSaving(true);
    try {
      const value = needsTime ? stamp(date, time) : undefined;
      const data = next === 'loaded' ? { loadedAt: value } : next === 'completed' ? { unloadedAt: value } : {};
      const response = await loadService.setStatus(load._id || load.id, next, data);
      toast(next === 'completed' ? 'Load completed successfully.' : next === 'in_transit' ? 'Load is now in transit.' : 'Load marked as loaded.', 'success'); onComplete(response);
    } catch (error) {
      toast(error.status === 409 ? 'This load was updated by another user. Latest details have been refreshed.' : (error.message || 'Unable to update load.'), 'error');
      if (error.status === 409) onComplete();
    } finally { setSaving(false); }
  }
  return <Modal isOpen title={next === 'loaded' ? 'Mark Loaded' : next === 'in_transit' ? 'Mark In Transit' : 'Mark Unloaded'} onClose={saving ? () => {} : onClose} size="sm"><form onSubmit={submit} className="p-5 space-y-4">{needsTime ? <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><FormInput id="transition-date" label={next === 'loaded' ? 'Actual Load Date' : 'Actual Unload Date'} type="date" value={date} onChange={(event) => setDate(event.target.value)} /><FormInput id="transition-time" label={next === 'loaded' ? 'Actual Load Time' : 'Actual Unload Time'} type="time" value={time} onChange={(event) => setTime(event.target.value)} /></div> : <p className="text-sm text-slate-600">Confirm that this load has entered transit.</p>}<div className="flex justify-end gap-2"><SecondaryButton type="button" onClick={onClose} disabled={saving}>Cancel</SecondaryButton><PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving…' : 'Confirm'}</PrimaryButton></div></form></Modal>;
}

function LoadDetails({ load, isAdmin, onEdit, onTransition, onPdf, onPrint, onShare, downloading }) {
  const broker = load.brokerSnapshot || {};
  const transitionAction = load.status === 'pending_loading' ? 'Mark Loaded' : load.status === 'loaded' ? 'Mark In Transit' : load.status === 'in_transit' ? 'Mark Unloaded' : null;
  const ewayState = getEwayBillState(load.ewayBillNumber, load.ewayBillExpiresAt);
  const detail = (label, value) => <div className="min-w-0"><b className="text-slate-500">{label}</b><p className="break-words">{value || '—'}</p></div>;
  return <div className="p-5 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs text-slate-500">Route</p><p className="font-semibold break-words">{load.from || '—'} → {load.to || '—'}</p><p className="text-sm text-slate-600">LR: <strong>{load.lrNumber || '—'}</strong></p></div>
      <div className="load-detail-actions flex flex-wrap gap-2">
        {isAdmin && <SecondaryButton onClick={() => onEdit(load)}><Edit3 className="w-4 h-4" /> Edit Load</SecondaryButton>}
        {transitionAction && <PrimaryButton onClick={() => onTransition(load)}>{transitionAction}</PrimaryButton>}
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
      {detail('Broker Name', broker.name || broker.companyName)}{detail('Broker Company', broker.companyName)}{detail('Broker Contact', broker.mobile)}
      {detail('E-Way Bill Number', load.ewayBillNumber || 'Not Added')}
      <div><b className="text-slate-500">E-Way Validity</b><p className="mt-1"><EwayBadge load={load} />{load.ewayBillExpiresAt && <span className="ml-2 text-slate-500">{formatIndiaDate(load.ewayBillExpiresAt)}</span>}</p></div>
      {detail('Loaded At', indiaDateTime(load.loadedAt))}{detail('Unloaded At', indiaDateTime(load.unloadedAt))}
    </div>
    <section><h3 className="font-semibold border-b pb-2">Activity / History</h3>{load.history?.length ? <div className="mt-2 space-y-2">{load.history.map((item) => <p key={item._id || item.at} className="text-xs text-slate-600">{String(item.event || 'Activity').replaceAll('_', ' ')} by {item.displayName || item.accountType || 'System'} · {indiaDateTime(item.at)}</p>)}</div> : <p className="text-xs text-slate-500 mt-2">No activity history available.</p>}</section>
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

export default function LoadManagementWorkflow() {
  const toast = useContext(ToastContext); const { accountType } = useAuth(); const isAdmin = accountType === 'admin';
  const [loads, setLoads] = useState([]); const [selected, setSelected] = useState(null); const [transition, setTransition] = useState(null);
  const [entry, setEntry] = useState(false); const [editLoad, setEditLoad] = useState(null); const [share, setShare] = useState(null);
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
    loadService.list({ page, limit: 25, q: search || undefined, ewayStatus: ewayFilter || undefined })
      .then((data) => { if (live) { setLoads(data.results || []); setTotal(data.total || 0); setPages(data.pages || 1); } })
      .catch((err) => live && setError(err.message || 'Unable to load records'))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [search, ewayFilter, page, refresh]);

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

  return <div className="max-w-[1400px] mx-auto">
    <PageHeader title="LR / Load Management" subtitle="Operational consignment workflow" actions={<PrimaryButton onClick={() => setEntry(true)}><Package className="w-4 h-4" /> New Load Entry</PrimaryButton>} />
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
      <AttentionCard title="E-Way Expiring Soon · 48h" value={stats.ewayExpiringSoon} icon={CalendarClock} tone="amber" active={ewayFilter === 'expiringSoon'} onClick={() => toggleEwayFilter('expiringSoon')} />
      <AttentionCard title="E-Way Expires Today" value={stats.ewayExpiresToday} icon={AlertTriangle} tone="amber" active={ewayFilter === 'expiresToday'} onClick={() => toggleEwayFilter('expiresToday')} />
      <AttentionCard title="Expired E-Way Bills" value={stats.ewayExpired} icon={AlertTriangle} tone="rose" active={ewayFilter === 'expired'} onClick={() => toggleEwayFilter('expired')} />
    </div>
    <div className="card p-4 mb-5"><FormInput id="load-search-workflow" label="Search LR, route, vehicle or broker" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />{ewayFilter && <button type="button" className="mt-3 text-sm text-navy-700 underline" onClick={() => toggleEwayFilter(ewayFilter)}>Clear E-Way filter</button>}</div>
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3"><h2 className="text-sm font-semibold text-slate-700">Load Register</h2><span className="text-xs text-slate-500">{total} record{total === 1 ? '' : 's'}</span></div>
      {loading ? <div role="status" className="p-10 text-center"><Loader2 className="animate-spin mx-auto" /></div> : error ? <div className="p-8 text-center text-rose-600">{error}<br /><SecondaryButton onClick={() => setRefresh((value) => value + 1)}><RefreshCw className="w-4 h-4" /> Retry</SecondaryButton></div> : loads.length === 0 ? <div className="p-10 text-center text-sm text-slate-500">No loads match this search or filter.</div> : <div className="overflow-x-auto"><table className="mobile-table w-full" aria-label="Load Register"><thead><tr>{['LR', 'Route', 'Vehicle', 'Status', 'E-Way Bill', 'Loaded', 'Action'].map((label) => <th className="table-header whitespace-nowrap" key={label}>{label}</th>)}</tr></thead><tbody>{loads.map((load) => <tr key={load._id || load.id}>
        <td data-label="LR" className="table-cell table-card-title font-semibold break-words">{load.lrNumber || '—'}</td>
        <td data-label="Route" className="table-cell break-words">{load.from || '—'} → {load.to || '—'}</td>
        <td data-label="Vehicle" className="table-cell break-words">{load.vehicleNumber || '—'}</td>
        <td data-label="Status" className="table-cell"><LoadStatusBadge status={load.status} /></td>
        <td data-label="E-Way Bill" className="table-cell"><span className="block max-w-48 truncate" title={load.ewayBillNumber || ''}>{load.ewayBillNumber || '—'}</span><EwayBadge load={load} /></td>
        <td data-label="Loaded" className="table-cell text-xs whitespace-nowrap">{indiaDateTime(load.loadedAt)}</td>
        <td data-label="Action" className="table-cell table-card-actions"><SecondaryButton onClick={() => loadService.getById(load._id || load.id).then(setSelected).catch((err) => toast(err.message || 'Unable to open Load.', 'error'))}><Eye className="w-4 h-4" /> View</SecondaryButton></td>
      </tr>)}</tbody></table></div>}
      {!loading && !error && total > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3"><span className="text-xs text-slate-500">Page {page} of {pages}</span><div className="flex gap-2"><SecondaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft className="w-4 h-4" /> Previous</SecondaryButton><SecondaryButton disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next <ChevronRight className="w-4 h-4" /></SecondaryButton></div></div>}
    </div>
    <Modal isOpen={Boolean(selected)} title={selected ? `Load ${selected.lrNumber}` : 'Load Details'} onClose={() => setSelected(null)} size="lg">{selected && <LoadDetails load={selected} isAdmin={isAdmin} onEdit={setEditLoad} onTransition={setTransition} onPdf={handlePdf} onPrint={() => window.print()} onShare={startShare} downloading={downloading} />}</Modal>
    {transition && <TransitionDialog load={transition} toast={toast} onClose={() => setTransition(null)} onComplete={async () => { setTransition(null); await refreshDetails(); }} />}
    <LoadEntryForm isOpen={entry} onClose={() => setEntry(false)} onCreated={() => setRefresh((value) => value + 1)} showToast={toast} />
    {isAdmin && <LoadEntryForm isOpen={Boolean(editLoad)} load={editLoad} onClose={() => setEditLoad(null)} onUpdated={refreshDetails} showToast={toast} />}
    <Modal isOpen={Boolean(share)} title="WhatsApp Click-to-Chat" onClose={() => setShare(null)} size="md">{share && <div className="p-5 space-y-4"><p className="text-sm text-slate-600">Recipient: <strong>{share.recipient}</strong>. Review the message, then continue to WhatsApp and send it yourself.</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm font-sans text-slate-800">{share.message}</pre><div className="flex justify-end gap-2"><SecondaryButton onClick={() => setShare(null)}>Cancel</SecondaryButton><PrimaryButton onClick={confirmShare}><MessageCircle className="w-4 h-4" /> Open WhatsApp</PrimaryButton></div></div>}</Modal>
  </div>;
}
