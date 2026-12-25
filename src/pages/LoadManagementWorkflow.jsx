import React, { useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, Download, Edit3, Eye, Loader2, MessageCircle, Package, PhoneCall, Printer, RefreshCw, Trash2 } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import LoadPrintSheet from '../components/LoadPrintSheet';
import { FormInput } from '../components/FormFields';
import { DangerButton, PrimaryButton, SecondaryButton } from '../components/Buttons';
import { ToastContext } from '../layouts/AppLayout';
import { useAuth } from '../context/AuthContext';
import { loadService } from '../services/loadService';
import { lrPartyService } from '../services/lrPartyService';
import { lrBrokerService } from '../services/lrBrokerService';
import { isAndroid, openWhatsApp } from '../services/platform.mjs';
import { downloadLoadPdf } from '../services/loadPdfService.mjs';
import { buildLoadWhatsAppShare } from '../utils/loadWhatsApp.mjs';
import { driverTelUri } from '../utils/driverPhone.mjs';
import { canMarkLoadDelivered, loadRegisterStatus, loadStatusPresentation } from '../utils/loadWorkflow.mjs';
import { MAX_LOAD_REMARK_LENGTH, createLoadRemarkRequestId, latestLoadRemark, validateLoadRemark } from '../utils/loadRemarks.mjs';
import { loadActivityEntries, loadActivityPresentation } from '../utils/loadActivity.mjs';
import { formatIndiaDate, getLoadEwayBillState } from '../utils/ewayBill.mjs';
import { ewayBillsFromLoad } from '../utils/ewayBills.mjs';
import LoadEntryForm from '../components/LoadEntryForm';
import { loadCreatedTargetId } from '../utils/loadCreatedTarget.mjs';
import { displayLoadPoints } from '../utils/loadPoints.mjs';
import { loadPartiesFromRecord } from '../utils/loadParties.mjs';
import { openOrDownloadPod } from '../services/podDocumentService.mjs';

const indiaDateTime = (value) => formatIndiaDate(value, { dateStyle: 'medium', timeStyle: 'short' });
const indiaDate = (value) => formatIndiaDate(value, { dateStyle: 'medium' });
const businessDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '—';
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date) : '—';
};

function LoadStatusBadge({ status }) {
  const presentation = loadStatusPresentation(status);
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${presentation.badgeClass}`}>{presentation.label}</span>;
}

function EwayBadge({ load }) {
  const bills = ewayBillsFromLoad(load).filter((bill) => String(bill.number || '').trim());
  const state = getLoadEwayBillState(load);
  if (state.state === 'not_added') return <span className="text-slate-400">Not Added</span>;
  const tones = { neutral: 'bg-slate-100 text-slate-600', success: 'bg-emerald-50 text-emerald-700', warning: 'bg-amber-50 text-amber-800', danger: 'bg-rose-50 text-rose-700' };
  return <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${tones[state.tone]}`} title={bills.map((bill) => `${bill.number} - Expires ${bill.expiryDate ? formatIndiaDate(bill.expiryDate) : 'Not Set'}`).join(' | ') || state.label}>{state.label}</span>;
}
function TransitionDialog({ load, onClose, onComplete, onUploadPods, toast }) {
  const next = load.status === 'pending_loading' ? 'loaded' : load.status === 'loaded' ? 'in_transit' : 'completed';
  const isDelivery = next === 'completed';
  const [saving, setSaving] = useState(false);
  const [deliveryStep, setDeliveryStep] = useState('confirm');
  const [stagedPods, setStagedPods] = useState([]);
  const submitLock = useRef(false);
  async function submitOtherStatus(event) {
    event.preventDefault(); if (submitLock.current) return; submitLock.current = true; setSaving(true);
    try {
      const response = await loadService.setStatus(load._id || load.id, next);
      toast(next === 'in_transit' ? 'Load is now in transit.' : 'Load marked as loaded.', 'success');
      onComplete(response, false);
    } catch (error) {
      toast(error.status === 409 ? 'This load was already delivered or changed by another user. Latest details have been refreshed.' : (error.message || 'Unable to update load.'), 'error');
      if (error.status === 409) onComplete();
    } finally { submitLock.current = false; setSaving(false); }
  }
  async function completeDelivery(withPods) {
    if (submitLock.current) return; submitLock.current = true; setSaving(true);
    let response;
    try {
      response = await loadService.markDelivered(load._id || load.id);
    } catch (error) {
      toast(error.status === 409 ? 'This load was already delivered or changed by another user. Latest details have been refreshed.' : (error.message || 'Unable to update load.'), 'error');
      if (error.status === 409) onComplete();
      submitLock.current = false; setSaving(false); return;
    }
    onComplete(response, false);
    try {
      if (withPods && stagedPods.length) await onUploadPods(response, stagedPods, { deliveryCompleted: true });
      else toast('Load marked as delivered.', 'success');
    } catch (error) {
      toast(`Delivery completed, but POD upload failed. You can upload it later from Load Details. ${error.message || ''}`, 'error');
    } finally { submitLock.current = false; setSaving(false); }
  }
  const title = isDelivery ? (deliveryStep === 'confirm' ? 'Delivery Confirmation' : 'Proof of Delivery') : next === 'loaded' ? 'Mark Loaded' : 'Mark In Transit';
  return <Modal isOpen title={title} onClose={saving ? () => {} : onClose} size="sm">
    {isDelivery ? deliveryStep === 'confirm' ? <div className="space-y-4 p-5"><p className="text-sm text-slate-600">Confirm delivery. The current server time will be recorded when you complete delivery.</p><div className="flex flex-wrap justify-end gap-2"><SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton><PrimaryButton type="button" onClick={() => setDeliveryStep('pod')}>Continue to POD</PrimaryButton></div></div> : <div className="space-y-4 p-5"><p className="text-sm text-slate-600">Upload one or more Proof of Delivery files, or complete delivery without POD. Files are uploaded after delivery is completed.</p><label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-slate-300 px-3 text-sm font-medium">Upload POD<input type="file" className="sr-only" multiple disabled={saving} accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" onChange={(event) => setStagedPods(Array.from(event.target.files || []))} /></label>{stagedPods.length > 0 && <ul aria-label="Selected POD files" className="list-inside list-disc text-sm text-slate-700">{stagedPods.map((file, index) => <li key={`${file.name}-${index}`} className="break-all">{file.name}</li>)}</ul>}<div className="flex flex-wrap justify-end gap-2"><SecondaryButton type="button" onClick={() => setDeliveryStep('confirm')} disabled={saving}>Back</SecondaryButton><SecondaryButton type="button" disabled={saving} onClick={() => completeDelivery(false)}>{saving ? 'Completing…' : 'Complete Without POD'}</SecondaryButton><PrimaryButton type="button" disabled={saving} onClick={() => completeDelivery(true)}>{saving ? 'Completing…' : 'Complete Delivery'}</PrimaryButton></div></div> : <form onSubmit={submitOtherStatus} className="p-5 space-y-4"><p className="text-sm text-slate-600">{next === 'loaded' ? 'Confirm that loading is complete.' : 'Confirm that this load has entered transit.'}</p><div className="flex flex-wrap justify-end gap-2"><SecondaryButton type="button" onClick={onClose} disabled={saving}>Cancel</SecondaryButton><PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving…' : 'Confirm'}</PrimaryButton></div></form>}
  </Modal>;
}

function DeleteLoadDialog({ load, onClose, onConfirm, saving, error }) {
  const hasPods = Array.isArray(load?.podDocuments) && load.podDocuments.length > 0;
  return <Modal isOpen={Boolean(load)} title="Delete LR / Load?" onClose={saving ? () => {} : onClose} size="sm">
    {load && <div className="space-y-4 p-5">
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>This will permanently remove the LR from Load Management. This action cannot be undone.</p><p className="mt-2"><strong>LR:</strong> {load.lrNumber || '—'}{load.memoNumber ? ` · Memo ${load.memoNumber}` : ''}</p><p className="mt-1"><strong>Route:</strong> {load.from || '—'} → {load.to || '—'}</p></div>
      {hasPods && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">This LR has {load.podDocuments.length} attached POD document{load.podDocuments.length === 1 ? '' : 's'} and cannot be deleted. Delete the POD document{load.podDocuments.length === 1 ? '' : 's'} first.</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2"><SecondaryButton disabled={saving} onClick={onClose}>Cancel</SecondaryButton><DangerButton disabled={saving || hasPods} onClick={onConfirm}>{saving ? 'Deleting…' : 'Delete LR'}</DangerButton></div>
    </div>}
  </Modal>;
}

function LoadDetails({ load, isAdmin, onEdit, onDelete, onTransition, onPdf, onPrint, onShare, onRemarkAdded, onLoadChanged, onUploadPods, podUploading, toast, downloading }) {
  const [remarkText, setRemarkText] = useState('');
  const [savingRemark, setSavingRemark] = useState(false);
  const [remarkDialogOpen, setRemarkDialogOpen] = useState(false);
  const remarkSubmitLock = useRef(false);
  const remarkRequest = useRef(null);
  const broker = load.brokerSnapshot || {};
  const transitionAction = load.status === 'pending_loading' ? 'Mark Loaded' : load.status === 'loaded' ? 'Mark In Transit' : canMarkLoadDelivered(load) ? 'Mark as Delivered' : null;
  const ewayBills = ewayBillsFromLoad(load).filter((bill) => String(bill.number || '').trim());
  const detail = (label, value) => <div className="min-w-0"><b className="text-slate-500">{label}</b><p className="break-words">{value || '—'}</p></div>;
  const remarkError = validateLoadRemark(remarkText);
  const latestRemark = latestLoadRemark(load.remarks);
  const activityEntries = loadActivityEntries(load.history, load.remarks);
  const consignors = loadPartiesFromRecord(load, 'consignor');
  const consignees = loadPartiesFromRecord(load, 'consignee');
  const partyDetail = (label, parties) => <div className="min-w-0"><b className="text-slate-500">{parties.length > 1 ? `${label}s` : label}</b>{parties.length > 1 ? <ol className="mt-1 list-inside list-decimal space-y-1">{parties.map((party, index) => <li key={`${label}-${index}`} className="break-words">{party.name || '—'}{party.contactNumber && <span className="block pl-5 text-xs text-slate-500">Contact: {party.contactNumber}</span>}</li>)}</ol> : <><p className="mt-1 break-words">{parties[0]?.name || '—'}</p>{parties[0]?.contactNumber && <p className="mt-1 break-words text-xs text-slate-500">Contact: {parties[0].contactNumber}</p>}</>}</div>;

  function openRemarkDialog() {
    setRemarkText('');
    setRemarkDialogOpen(true);
  }

  async function submitRemark(event) {
    event.preventDefault();
    if (remarkSubmitLock.current || remarkError) return;
    remarkSubmitLock.current = true;
    setSavingRemark(true);
    try {
      const text = remarkText.trim();
      if (!remarkRequest.current || remarkRequest.current.text !== text) remarkRequest.current = { text, requestId: createLoadRemarkRequestId() };
      const updatedLoad = await loadService.addRemark(load._id || load.id, text, remarkRequest.current.requestId);
      onRemarkAdded(updatedLoad);
      remarkRequest.current = null;
      setRemarkText('');
      setRemarkDialogOpen(false);
      toast('Load remark added successfully.', 'success');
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
        {isAdmin && <SecondaryButton className="text-red-700 hover:bg-red-50" onClick={() => onDelete(load)}><Trash2 className="w-4 h-4" /> Delete LR</SecondaryButton>}
        {transitionAction && <PrimaryButton onClick={() => onTransition(load)}>{transitionAction}</PrimaryButton>}
        <DriverCallLink number={load.driverMobile} />
        <SecondaryButton onClick={() => onPdf(load)} disabled={downloading}><Download className="w-4 h-4" /> {downloading ? 'Preparing…' : 'Download PDF'}</SecondaryButton>
        <SecondaryButton onClick={onPrint}><Printer className="w-4 h-4" /> Print</SecondaryButton>
        <SecondaryButton onClick={() => onShare(load)}><MessageCircle className="w-4 h-4" /> Share on WhatsApp</SecondaryButton>
      </div>
    </div>
    <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-4">
      <div className="min-w-0"><b className="text-slate-500">Latest Remark</b><p className="mt-1 whitespace-pre-wrap break-words text-slate-800">{latestRemark?.text || 'No remark added'}</p></div>
      <SecondaryButton className="min-h-11 shrink-0" onClick={openRemarkDialog}>{latestRemark ? 'Update Remark' : 'Add Remark'}</SecondaryButton>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3 text-sm">
      <div><b className="text-slate-500">Status</b><p className="mt-1"><LoadStatusBadge status={load.status} /></p></div>{detail('Packages', load.packageQuantity == null ? '—' : `${load.packageQuantity} packages`)}
      {detail('Weight', load.weight == null ? '—' : `${load.weight} ${load.weightUnit || ''}`)}{partyDetail('Consignor', consignors)}
      {detail('Loading Points', displayLoadPoints(load, 'loadingPoints', 'loadingPoint'))}{partyDetail('Consignee', consignees)}
      {detail('Unloading Points', displayLoadPoints(load, 'unloadingPoints', 'unloadingPoint'))}
      {detail('Vehicle Number', load.vehicleNumber)}{detail('Driver Mobile', load.driverMobile)}
      {detail('Broker Name', broker.name || broker.companyName || 'No Broker')}{detail('Broker Contact', broker.mobile)}
      <div className="min-w-0"><b className="text-slate-500">E-Way Bills</b>{ewayBills.length ? <ul className="mt-1 space-y-1">{ewayBills.map((bill, index) => <li key={`${bill.number}-${index}`} className="break-words">{bill.number} - Expires {bill.expiryDate ? formatIndiaDate(bill.expiryDate) : 'Not Set'}</li>)}</ul> : <p className="mt-1">Not Added</p>}<div className="mt-2"><EwayBadge load={load} /></div></div>
      {detail('Load Date', businessDate(load.loadDate))}{load.loadedAt && detail('Loaded At', indiaDate(load.loadedAt))}{load.unloadedAt && detail('Delivery Date', indiaDate(load.unloadedAt))}
    </div>
    {load.status === 'completed' && <section aria-labelledby="pod-documents-heading" className="min-w-0 rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 id="pod-documents-heading" className="font-semibold">POD Documents</h3><label className={`inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-white ${podUploading ? 'bg-slate-400' : 'cursor-pointer bg-navy-600'}`}>Upload POD<input type="file" className="sr-only" multiple disabled={podUploading} accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" onChange={(event) => onUploadPods(load, event)} /></label></div>
      {load.podDocuments?.length ? <ul className="mt-3 divide-y divide-slate-100">{load.podDocuments.map((pod) => <li key={pod.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><div className="min-w-0"><p className="break-all font-medium">{pod.originalFilename}</p><p className="text-xs text-slate-500">{pod.contentType} · {(pod.size / (1024 * 1024)).toFixed(2)} MB · {pod.uploadedAt ? indiaDateTime(pod.uploadedAt) : '—'} · {pod.displayName || (pod.accountType === 'admin' ? 'Admin' : 'Employee')}</p></div><div className="flex flex-wrap gap-2"><SecondaryButton onClick={() => openOrDownloadPod(load._id || load.id, pod.id, 'view').catch((error) => toast(error.message || 'Unable to open POD.', 'error'))}>View</SecondaryButton><SecondaryButton onClick={() => openOrDownloadPod(load._id || load.id, pod.id, 'download').catch((error) => toast(error.message || 'Unable to download POD.', 'error'))}>Download</SecondaryButton>{isAdmin && <SecondaryButton onClick={async () => { if (!window.confirm(`Delete ${pod.originalFilename}?`)) return; try { await loadService.deletePod(load._id || load.id, pod.id); toast('POD deleted.', 'success'); onLoadChanged(await loadService.getById(load._id || load.id)); } catch (error) { toast(error.message || 'Unable to delete POD.', 'error'); } }}>Delete</SecondaryButton>}</div></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No POD documents uploaded.</p>}
    </section>}
    <section aria-labelledby="load-activity-heading" className="min-w-0"><h3 id="load-activity-heading" className="font-semibold border-b pb-2">Activity / History</h3>{activityEntries.length ? <ol aria-live="polite" className="mt-2 ml-2 border-l border-slate-200">{activityEntries.map((item) => {
      const presentation = loadActivityPresentation(item);
      const metadata = [presentation.actor, presentation.role, presentation.legacyTime || (presentation.occurredAt && indiaDateTime(presentation.occurredAt))].filter(Boolean);
      return <li key={item.activityId} className="relative min-w-0 pb-4 pl-4 text-sm last:pb-0"><span aria-hidden="true" className={`absolute -left-[5px] top-1 h-2 w-2 rounded-full ring-2 ring-white ${item.kind === 'remark' ? 'bg-amber-500' : 'bg-slate-400'}`} />
        <p className="font-semibold text-slate-800">{presentation.title}</p>
        {presentation.text && <p className="mt-1 whitespace-pre-wrap break-words font-medium text-slate-700">{presentation.text}</p>}
        {presentation.previousValue !== undefined && <p className="mt-1 text-xs text-slate-600">{presentation.previousValue ? indiaDate(presentation.previousValue) : 'Not set'} → {presentation.newValue ? indiaDate(presentation.newValue) : 'Cleared'}</p>}
        {metadata.length > 0 && <p className="mt-1 break-words text-xs text-slate-500">{metadata.join(' · ')}</p>}
      </li>;
    })}</ol> : <p className="mt-2 text-xs text-slate-500">No activity history available.</p>}</section>
    <Modal isOpen={remarkDialogOpen} title={latestRemark ? 'Update Remark' : 'Add Remark'} onClose={() => { if (!savingRemark) setRemarkDialogOpen(false); }} size="sm">
      <form onSubmit={submitRemark} className="p-5 space-y-4">
        <p className="text-sm text-slate-600">This adds a new remark to Activity. Existing remarks remain unchanged.</p>
        <div>
          <label htmlFor="load-remark-text" className="mb-1 block text-sm font-medium text-slate-700">Remark</label>
          <textarea id="load-remark-text" value={remarkText} onChange={(event) => setRemarkText(event.target.value)} maxLength={MAX_LOAD_REMARK_LENGTH} rows={4} placeholder="Add a load update..." aria-describedby="load-remark-count" className="w-full min-w-0 max-w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-200" />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2"><span id="load-remark-count" className="text-xs text-slate-500">{remarkText.length}/{MAX_LOAD_REMARK_LENGTH}</span>{remarkText.length > 0 && remarkError && <p role="alert" className="text-xs text-rose-600">{remarkError}</p>}</div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <SecondaryButton type="button" disabled={savingRemark} onClick={() => setRemarkDialogOpen(false)}>Cancel</SecondaryButton>
          <PrimaryButton type="submit" disabled={savingRemark || Boolean(remarkError)} className="min-h-11">{savingRemark ? 'Saving...' : latestRemark ? 'Update Remark' : 'Add Remark'}</PrimaryButton>
        </div>
      </form>
    </Modal>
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
  const [loads, setLoads] = useState([]); const [selected, setSelected] = useState(null); const [transition, setTransition] = useState(null);
  const [createdLoadId, setCreatedLoadId] = useState('');
  const [entry, setEntry] = useState(false); const [editLoad, setEditLoad] = useState(null); const [share, setShare] = useState(null);
  const [registerView, setRegisterView] = useState('active');
  const [sectionTab, setSectionTab] = useState('loads'); const [lrPartySearch, setLRPartySearch] = useState(''); const [lrParties, setLRParties] = useState([]); const [lrPartyLoading, setLRPartyLoading] = useState(false);
  const [lrBrokerSearch, setLRBrokerSearch] = useState(''); const [lrBrokers, setLRBrokers] = useState([]); const [lrBrokerLoading, setLRBrokerLoading] = useState(false);
  const [search, setSearch] = useState(''); const [ewayFilter, setEwayFilter] = useState(''); const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0); const [pages, setPages] = useState(1); const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true); const [downloading, setDownloading] = useState(false); const [error, setError] = useState(''); const [refresh, setRefresh] = useState(0); const [deleteTarget, setDeleteTarget] = useState(null); const [deleteError, setDeleteError] = useState(''); const [deleting, setDeleting] = useState(false);
  const [podUploading, setPodUploading] = useState(false);
  const podUploadLock = useRef(false);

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

  useEffect(() => {
    if (sectionTab !== 'parties') return undefined;
    let live = true; setLRPartyLoading(true);
    lrPartyService.list({ q: lrPartySearch, limit: 100 })
      .then((data) => live && setLRParties(data.parties || []))
      .catch((err) => live && toast(err.message || 'Unable to load LR Parties.', 'error'))
      .finally(() => live && setLRPartyLoading(false));
    return () => { live = false; };
  }, [sectionTab, lrPartySearch, refresh]);

  useEffect(() => {
    if (sectionTab !== 'brokers') return undefined;
    let live = true; setLRBrokerLoading(true);
    lrBrokerService.list({ q: lrBrokerSearch, limit: 100 })
      .then((data) => live && setLRBrokers(data.brokers || []))
      .catch((err) => live && toast(err.message || 'Unable to load LR Brokers.', 'error'))
      .finally(() => live && setLRBrokerLoading(false));
    return () => { live = false; };
  }, [sectionTab, lrBrokerSearch, refresh]);

  async function refreshDetails() {
    if (selected) {
      try { setSelected(await loadService.getById(selected._id || selected.id)); }
      catch (err) { toast(err.message || 'Unable to refresh Load details.', 'error'); }
    }
    setRefresh((value) => value + 1);
  }

  async function uploadPodFiles(load, files, { deliveryCompleted = false } = {}) {
    if (!files.length || podUploadLock.current) return;
    podUploadLock.current = true; setPodUploading(true);
    const loadId = load._id || load.id;
    try {
      let completed = 0;
      for (const file of files) { await loadService.uploadPod(loadId, file); completed += 1; }
      toast(deliveryCompleted ? (completed === 1 ? 'Delivery completed and POD uploaded successfully.' : `Delivery completed and ${completed} POD documents uploaded.`) : (completed === 1 ? 'POD uploaded successfully.' : `${completed} POD documents uploaded.`), 'success');
      const updatedLoad = await loadService.getById(loadId).catch(() => null);
      if (String(selected?._id || selected?.id || '') === String(loadId)) setSelected(updatedLoad);
      setRefresh((value) => value + 1);
    } catch (error) {
      toast(deliveryCompleted ? `Delivery completed, but POD upload failed. You can upload it later from Load Details. ${error.message || ''}` : (error.message || 'Unable to upload POD. Some selected files may already have uploaded.'), 'error');
      const updatedLoad = await loadService.getById(loadId).catch(() => load);
      if (String(selected?._id || selected?.id || '') === String(loadId)) setSelected(updatedLoad);
      setRefresh((value) => value + 1);
    } finally { podUploadLock.current = false; setPodUploading(false); }
  }

  function uploadPods(load, event) {
    const files = Array.from(event.target.files || []); event.target.value = '';
    return uploadPodFiles(load, files);
  }

  function handleTransitionComplete(response, delivered = false) {
    setTransition(null);
    void refreshDetails();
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
  function requestDelete(load) { setDeleteError(''); setDeleteTarget(load); }
  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true); setDeleteError('');
    try {
      const id = deleteTarget._id || deleteTarget.id;
      await loadService.delete(id);
      setLoads((current) => current.filter((item) => String(item._id || item.id) !== String(id)));
      setTotal((current) => Math.max(0, current - 1));
      if (String(selected?._id || selected?.id || '') === String(id)) setSelected(null);
      setDeleteTarget(null); setRefresh((value) => value + 1); toast('LR deleted successfully.', 'success');
      if (loads.length === 1 && page > 1) setPage((value) => value - 1);
    } catch (err) { setDeleteError(err.data?.error?.message || err.message || 'Unable to delete LR.'); }
    finally { setDeleting(false); }
  }

  const deliveredView = registerView === 'delivered';
  const columns = deliveredView
    ? ['LR No.', 'Route', 'Consignor', 'Consignee', 'Vehicle No.', 'Driver / Contact', 'Broker', 'Load Date', 'Loaded At', 'Latest Remark', 'Delivery Date', 'Action']
    : ['LR', 'Route', 'Vehicle', 'Status', 'E-Way Bill', 'Load Date', 'Loaded At', 'Latest Remark', 'Action'];

  return <div className="max-w-[1400px] mx-auto">
    <PageHeader title="LR / Load Management" subtitle="Operational consignment workflow" actions={sectionTab === 'loads' ? <PrimaryButton onClick={() => { setCreatedLoadId(''); setEntry(true); }}><Package className="w-4 h-4" /> New Load Entry</PrimaryButton> : null} />
    <div role="tablist" aria-label="LR Management sections" className="card mb-4 flex gap-2 p-2">
      <button type="button" role="tab" aria-selected={sectionTab === 'loads'} onClick={() => setSectionTab('loads')} className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-medium ${sectionTab === 'loads' ? 'bg-navy-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>Loads</button>
      <button type="button" role="tab" aria-selected={sectionTab === 'parties'} onClick={() => setSectionTab('parties')} className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-medium ${sectionTab === 'parties' ? 'bg-navy-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>Parties</button>
      <button type="button" role="tab" aria-selected={sectionTab === 'brokers'} onClick={() => setSectionTab('brokers')} className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-medium ${sectionTab === 'brokers' ? 'bg-navy-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>Brokers</button>
    </div>
    {sectionTab === 'parties' ? <section className="card min-w-0 overflow-hidden">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3"><h2 className="text-sm font-semibold text-slate-700">LR Parties</h2></div>
      <div className="p-4"><FormInput id="lr-party-search" label="Search LR Parties" value={lrPartySearch} onChange={(event) => setLRPartySearch(event.target.value)} placeholder="Search by Party name" /></div>
      {lrPartyLoading ? <div role="status" className="p-8 text-center text-sm text-slate-500">Loading Parties…</div> : lrParties.length ? <div className="grid min-w-0 grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">{lrParties.map((party) => <article key={party._id} className="min-w-0 rounded-lg border border-slate-200 p-3"><h3 className="break-words text-sm font-semibold text-slate-800">{party.name}</h3><p className="mt-1 break-words text-sm text-slate-600">{party.contactNumber || 'No contact saved'}</p></article>)}</div> : <p className="p-8 text-center text-sm text-slate-500">No LR Parties found.</p>}
    </section> : sectionTab === 'brokers' ? <section className="card min-w-0 overflow-hidden">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3"><h2 className="text-sm font-semibold text-slate-700">LR Brokers</h2></div>
      <div className="p-4"><FormInput id="lr-broker-search" label="Search LR Brokers" value={lrBrokerSearch} onChange={(event) => setLRBrokerSearch(event.target.value)} placeholder="Search by Broker name" /></div>
      {lrBrokerLoading ? <div role="status" className="p-8 text-center text-sm text-slate-500">Loading Brokers…</div> : lrBrokers.length ? <div className="grid min-w-0 grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">{lrBrokers.map((broker) => <article key={broker._id} className="min-w-0 rounded-lg border border-slate-200 p-3"><h3 className="break-words text-sm font-semibold text-slate-800">{broker.name}</h3><p className="mt-1 break-words text-sm text-slate-600">{broker.contactNumber || 'No contact saved'}</p></article>)}</div> : <p className="p-8 text-center text-sm text-slate-500">No LR Brokers found.</p>}
    </section> : <>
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
          <td data-label="Consignor" className="table-cell break-words">{loadPartiesFromRecord(load, 'consignor').map((party) => party.name).filter(Boolean).join(', ') || '—'}</td>
          <td data-label="Consignee" className="table-cell break-words">{loadPartiesFromRecord(load, 'consignee').map((party) => party.name).filter(Boolean).join(', ') || '—'}</td>
          <td data-label="Vehicle No." className="table-cell break-words">{load.vehicleNumber || '—'}</td>
          <td data-label="Driver / Contact" className="table-cell break-words">{load.driverMobile || '—'}</td>
          <td data-label="Broker" className="table-cell break-words">{load.brokerSnapshot?.companyName || load.brokerSnapshot?.name || '—'}</td>
          <td data-label="Load Date" className="table-cell text-xs">{businessDate(load.loadDate)}</td>
          <td data-label="Loaded At" className="table-cell text-xs">{load.loadedAt ? indiaDate(load.loadedAt) : '—'}</td>
          <td data-label="Latest Remark" className="table-cell"><span className="block max-w-40 truncate text-sm" title={latestLoadRemark(load.remarks)?.text || ''}>{latestLoadRemark(load.remarks)?.text || '—'}</span></td>
          <td data-label="Delivery Date" className="table-cell text-xs">{load.unloadedAt ? indiaDate(load.unloadedAt) : '—'}</td>
        </> : <>
          <td data-label="Vehicle" className="table-cell break-words">{load.vehicleNumber || '—'}</td>
          <td data-label="Status" className="table-cell"><LoadStatusBadge status={load.status} /></td>
          <td data-label="E-Way Bill" className="table-cell"><div className="max-w-48 space-y-1" title={ewayBillsFromLoad(load).map((bill) => bill.number).filter(Boolean).join(' | ')}>{ewayBillsFromLoad(load).length ? <><span className="block text-xs font-medium">{ewayBillsFromLoad(load).length} bill{ewayBillsFromLoad(load).length === 1 ? '' : 's'}</span>{ewayBillsFromLoad(load).slice(0, 2).map((bill, index) => <span key={`${bill.number}-${index}`} className="block truncate text-xs">{bill.number}</span>)}</> : <span className="text-slate-400">Not Added</span>}<EwayBadge load={load} /></div></td>
          <td data-label="Load Date" className="table-cell text-xs">{businessDate(load.loadDate)}</td>
          <td data-label="Loaded At" className="table-cell text-xs whitespace-nowrap">{load.loadedAt ? indiaDate(load.loadedAt) : '—'}</td>
          <td data-label="Latest Remark" className="table-cell"><span className="block max-w-40 truncate text-sm" title={latestLoadRemark(load.remarks)?.text || ''}>{latestLoadRemark(load.remarks)?.text || '—'}</span></td>
        </>}
        <td data-label="Action" className="table-cell table-card-actions"><div className="flex flex-wrap gap-2"><SecondaryButton onClick={() => openLoad(load)}><Eye className="w-4 h-4" /> View</SecondaryButton><DriverCallLink number={load.driverMobile} />{!deliveredView && canMarkLoadDelivered(load) && <PrimaryButton onClick={() => setTransition(load)} className="min-h-10 px-3">Delivery</PrimaryButton>}{isAdmin && <SecondaryButton className="text-red-700 hover:bg-red-50" onClick={() => requestDelete(load)}><Trash2 className="w-4 h-4" /> Delete</SecondaryButton>}</div></td>
      </tr>)}</tbody></table></div>}
      {!loading && !error && total > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3"><span className="text-xs text-slate-500">Page {page} of {pages}</span><div className="flex gap-2"><SecondaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft className="w-4 h-4" /> Previous</SecondaryButton><SecondaryButton disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next <ChevronRight className="w-4 h-4" /></SecondaryButton></div></div>}
    </div>
    <Modal isOpen={Boolean(selected)} title={selected ? `Load ${selected.lrNumber}` : 'Load Details'} onClose={() => setSelected(null)} size="lg">{selected && <LoadDetails load={selected} isAdmin={isAdmin} onEdit={setEditLoad} onDelete={requestDelete} onTransition={setTransition} onPdf={handlePdf} onPrint={() => window.print()} onShare={startShare} onRemarkAdded={setSelected} onLoadChanged={setSelected} onUploadPods={uploadPods} podUploading={podUploading} toast={toast} downloading={downloading} />}</Modal>
    {transition && <TransitionDialog load={transition} toast={toast} onClose={() => setTransition(null)} onComplete={handleTransitionComplete} onUploadPods={uploadPodFiles} />}
    <LoadEntryForm isOpen={entry} onClose={() => setEntry(false)} onCreateStarted={() => setCreatedLoadId('')} onCreated={rememberCreatedLoad} showToast={toast} />
    {isAdmin && <LoadEntryForm isOpen={Boolean(editLoad)} load={editLoad} onClose={() => setEditLoad(null)} onUpdated={refreshDetails} showToast={toast} />}
    {isAdmin && <DeleteLoadDialog load={deleteTarget} onClose={() => { if (!deleting) { setDeleteTarget(null); setDeleteError(''); } }} onConfirm={confirmDelete} saving={deleting} error={deleteError} />}
    <Modal isOpen={Boolean(share)} title="WhatsApp Click-to-Chat" onClose={() => setShare(null)} size="md">{share && <div className="p-5 space-y-4"><p className="text-sm text-slate-600">Recipient: <strong>{share.recipient}</strong>. Review the message, then continue to WhatsApp and send it yourself.</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm font-sans text-slate-800">{share.message}</pre><div className="flex justify-end gap-2"><SecondaryButton onClick={() => setShare(null)}>Cancel</SecondaryButton><PrimaryButton onClick={confirmShare}><MessageCircle className="w-4 h-4" /> Open WhatsApp</PrimaryButton></div></div>}</Modal>
    </>}
  </div>;
}
