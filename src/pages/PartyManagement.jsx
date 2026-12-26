import React, { useContext, useEffect, useRef, useState } from 'react';
import { Building2, Eye, Mail, MapPin, Pencil, Phone, Plus, Power, Search, Trash2, UserRound } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { FormInput, FormSelect, FormTextarea } from '../components/FormFields';
import CityAutocomplete from '../components/CityAutocomplete';
import { DangerButton, PrimaryButton, SecondaryButton } from '../components/Buttons';
import { ToastContext } from '../layouts/AppLayout';
import { partyService } from '../services/partyService';
import { useAuth } from '../context/AuthContext';
import { formatAutomationDate } from '../utils/partyAutomationDate.mjs';

const EMPTY_PARTY = {
  companyName: '', contactPerson: '', email: '', emails: [], mobile: '', mobiles: [], gstin: '', address: '', city: '', state: '', notes: '', status: 'active',
  proposalAutomation: { enabled: false, frequency: 'weekly', sendTime: '10:00', timezone: 'Asia/Kolkata', maxEmails: 1, emailsSent: 0, lastSentAt: null, nextSendAt: null, pausedAt: null },
};

const FREQUENCY_OPTIONS = [
  { value: 'daily', label: 'Daily' },
  { value: 'every2Days', label: 'Every 2 Days' },
  { value: 'every3Days', label: 'Every 3 Days' },
  { value: 'weekly', label: 'Weekly' },
];

function automationDefaults(value = {}) {
  return { ...EMPTY_PARTY.proposalAutomation, ...value };
}

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeMobile(value) {
  const raw = String(value || '').trim();
  if (!raw || !/^(?:(?:\+?91[\s-]?|0[\s-]?)?(?:[6-9]\d{4}|\([6-9]\d{4}\))[\s-]?\d{5})$/.test(raw)) return raw;
  const digits = raw.replace(/[()\s-]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return digits;
  if (/^\+?91[6-9]\d{9}$/.test(digits)) return digits.replace(/^\+?91/, '');
  if (/^0[6-9]\d{9}$/.test(digits)) return digits.slice(1);
  return raw;
}

function isIndianMobile(value) {
  return /^[6-9]\d{9}$/.test(normalizeMobile(value));
}

function contactList(value, fallback = '', normalizer = (item) => String(item || '').trim()) {
  const values = Array.isArray(value) && value.length ? value : [value || fallback];
  const seen = new Set();
  return values.map(normalizer).filter((item) => item && !seen.has(item.toLowerCase()) && (seen.add(item.toLowerCase()), true));
}

function ContactListInput({ id, label, type, values, onChange, error, placeholder, normalizer }) {
  const [draft, setDraft] = useState('');
  const addDraft = () => {
    const additions = draft.split(',').map((item) => normalizer(item)).filter(Boolean);
    const nextValues = [...values];
    additions.forEach((next) => {
      if (!nextValues.some((value) => value.toLowerCase() === next.toLowerCase())) nextValues.push(next);
    });
    if (nextValues.length !== values.length) onChange(nextValues);
    setDraft('');
  };
  return (
    <div>
      <label htmlFor={id} className="form-label block text-xs font-semibold text-slate-700 mb-1">{label}<span className="text-red-500 ml-0.5">*</span></label>
      <div className={`min-h-11 rounded-lg border bg-white px-2 py-1.5 flex flex-wrap items-center gap-1.5 ${error ? 'border-red-400' : 'border-slate-200'}`}>
        {values.map((value) => (
          <span key={value} className="inline-flex items-center gap-1 rounded-md bg-navy-50 border border-navy-200 px-2 py-1 text-xs font-medium text-navy-900 break-all">
            {value}
            <button type="button" className="text-slate-500 hover:text-red-600" onClick={() => onChange(values.filter((item) => item !== value))} aria-label={`Remove ${value}`}><span aria-hidden="true">x</span></button>
          </span>
        ))}
        <input id={id} type={type} value={draft} placeholder={values.length ? placeholder : `Enter ${label.toLowerCase()}`} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); addDraft(); } }} onBlur={addDraft} className="min-w-[150px] flex-1 border-0 bg-transparent px-1 py-1 text-xs outline-none" autoComplete="off" />
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Type and press Enter or comma to add another.</p>
      {error && <p role="alert" className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
}

function PartyForm({ value, onChange, errors, canConfigure = true }) {
  const set = (key, next) => onChange({ ...value, [key]: next });
  const automation = automationDefaults(value.proposalAutomation);
  const emails = contactList(value.emails, value.email, normalizeEmail);
  const mobiles = contactList(value.mobiles, value.mobile, normalizeMobile);
  const setAutomation = (key, next) => set('proposalAutomation', { ...automation, [key]: next });
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-6">
      <FormInput id="party-company" label="Company Name" required value={value.companyName} onChange={(e) => set('companyName', e.target.value)} error={errors.companyName} />
      <FormInput id="party-contact" label="Contact Person" value={value.contactPerson} onChange={(e) => set('contactPerson', e.target.value)} />
      <ContactListInput id="party-email" label="Email Addresses" type="email" values={emails} normalizer={normalizeEmail} onChange={(next) => onChange({ ...value, emails: next, email: next[0] || '' })} error={errors.email || errors.emails} placeholder="Add another email" />
      <ContactListInput id="party-mobile" label="Mobile Numbers" type="tel" values={mobiles} normalizer={normalizeMobile} onChange={(next) => onChange({ ...value, mobiles: next, mobile: next[0] || '' })} error={errors.mobile || errors.mobiles} placeholder="Add another mobile" />
      <FormInput id="party-gstin" label="GSTIN" value={value.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} />
      <FormSelect id="party-status" label="Status" value={value.status} onChange={(e) => set('status', e.target.value)} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
      <FormInput id="party-address" label="Address" value={value.address} onChange={(e) => set('address', e.target.value)} className="sm:col-span-2" />
      <CityAutocomplete id="party-city" label="City" value={value.city || ''} onChange={(city) => set('city', city)} />
      <FormInput id="party-state" label="State" value={value.state} onChange={(e) => set('state', e.target.value)} />
      <FormTextarea id="party-notes" label="Notes" rows={3} value={value.notes} onChange={(e) => set('notes', e.target.value)} className="sm:col-span-2" />
      {canConfigure && <fieldset className="sm:col-span-2 border-t border-slate-100 pt-4">
        <legend className="text-sm font-semibold text-slate-700">Proposal Email Automation</legend>
        <p className="text-xs text-slate-500 mt-1 mb-3">Configuration only. No emails are sent until a scheduler is added.</p>
        <label className="flex items-center gap-3 text-sm text-slate-700 mb-4">
          <input type="checkbox" checked={Boolean(automation.enabled)} onChange={(e) => setAutomation('enabled', e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-navy-700" />
          <span>Enable Automatic Proposal Email</span>
          <span className="text-xs text-slate-400">{automation.enabled ? 'ON' : 'OFF'}</span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormSelect id="party-frequency" label="Frequency" value={automation.frequency} onChange={(e) => setAutomation('frequency', e.target.value)} options={FREQUENCY_OPTIONS} />
          <FormInput id="party-send-time" label="Send Time" type="time" value={automation.sendTime} onChange={(e) => setAutomation('sendTime', e.target.value)} error={errors.sendTime} />
          <FormInput id="party-max-emails" label="Maximum Emails" type="number" min="1" step="1" inputMode="numeric" value={automation.maxEmails} onChange={(e) => setAutomation('maxEmails', e.target.value)} error={errors.maxEmails} />
        </div>
        <p className="text-[11px] text-slate-500 mt-3">Timezone: Asia/Kolkata · Sent: {automation.emailsSent || 0} · Last sent: {formatAutomationDate(automation.lastSentAt)} · Next scheduled: {formatAutomationDate(automation.nextSendAt)}</p>
      </fieldset>}
    </div>
  );
}

function Detail({ label, value, icon }) {
  if (!value) return null;
  return <div className="flex min-w-0 items-start gap-3"><span className="text-navy-600 mt-0.5 shrink-0">{icon}</span><div className="min-w-0"><p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">{label}</p><p className="break-words text-sm text-slate-700 [overflow-wrap:anywhere]">{value}</p></div></div>;
}

function PartyCard({ party, isEmployee, isAdmin, sendingNow, onView, onSend, onEdit, onToggleStatus, onPermanentDelete }) {
  const automation = automationDefaults(party.proposalAutomation);
  const partyEmail = party.email?.trim();
  const automationLabel = automation.enabled ? 'Automation on' : automation.pausedAt ? 'Automation paused' : 'Automation off';

  return (
    <article className="party-mobile-card min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-base font-semibold leading-snug text-slate-800 [overflow-wrap:anywhere]">{party.companyName}</h2>
          {party.contactPerson && <p className="mt-1 break-words text-sm text-slate-600 [overflow-wrap:anywhere]">{party.contactPerson}</p>}
        </div>
        <StatusBadge status={party.status} />
      </div>

      <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 text-sm">
        {party.mobile && <p className="break-words text-slate-700"><span className="font-medium text-slate-500">Mobile: </span>{party.mobile}</p>}
        {partyEmail && <p className="break-all text-slate-700"><span className="font-medium text-slate-500">Email: </span>{partyEmail}</p>}
        {party.gstin && <p className="break-all font-mono text-xs text-slate-700"><span className="font-sans font-medium text-slate-500">GSTIN: </span>{party.gstin}</p>}
      </div>

      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
        <span className={`font-semibold ${automation.enabled ? 'text-emerald-700' : automation.pausedAt ? 'text-amber-700' : 'text-slate-500'}`}>{automationLabel}</span>
        <span className="break-words">Last sent: {automation.lastSentAt ? formatAutomationDate(automation.lastSentAt) : 'Never'}</span>
        {automation.enabled && <span className="break-words">Next: {formatAutomationDate(automation.nextSendAt)}</span>}
      </div>

      <div className="mt-3 flex min-w-0 flex-wrap gap-2 border-t border-slate-100 pt-3">
        <SecondaryButton className="min-h-11" onClick={() => onView(party)}><Eye className="h-4 w-4" /> View</SecondaryButton>
        <SecondaryButton className="min-h-11" disabled={!partyEmail || sendingNow} title={partyEmail ? 'Send Proposal' : 'Email address required'} onClick={() => onSend(party)}><Mail className="h-4 w-4" /> Send Proposal</SecondaryButton>
        {!isEmployee && <>
          <SecondaryButton className="min-h-11" onClick={() => onEdit(party)}><Pencil className="h-4 w-4" /> Edit</SecondaryButton>
          <SecondaryButton className="min-h-11" onClick={() => onToggleStatus(party)}><Power className="h-4 w-4" /> {party.status === 'active' ? 'Deactivate' : 'Activate'}</SecondaryButton>
          {isAdmin && <DangerButton className="min-h-11" onClick={() => onPermanentDelete(party)}><Trash2 className="h-4 w-4" /> Permanently Delete</DangerButton>}
        </>}
      </div>
    </article>
  );
}

export default function PartyManagement() {
  const showToast = useContext(ToastContext);
  const { accountType } = useAuth();
  const isEmployee = accountType === 'employee';
  const isAdmin = accountType === 'admin';
  const [parties, setParties] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [automationFilter, setAutomationFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(EMPTY_PARTY);
  const [formErrors, setFormErrors] = useState({});
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [sendingNow, setSendingNow] = useState(false);
  const [confirmingSend, setConfirmingSend] = useState(null);
  const [emailFormat, setEmailFormat] = useState('first_time');
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState(null);
  const [permanentDeleteStep, setPermanentDeleteStep] = useState(1);
  const [permanentDeleteConfirmation, setPermanentDeleteConfirmation] = useState('');
  const [permanentDeleteError, setPermanentDeleteError] = useState('');
  const [permanentDeleteLoading, setPermanentDeleteLoading] = useState(false);
  const permanentDeleteInFlight = useRef(false);
  const sendInFlight = useRef(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [searchParams] = useSearchParams();

  useEffect(() => {
    const filter = searchParams.get('automation') || '';
    if (['active', 'paused', 'never-sent', 'failed'].includes(filter)) setAutomationFilter(filter);
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      let active = true;
      setLoading(true); setError('');
      partyService.list({ page, limit: 12, q: search.trim() || undefined, status: status || undefined, automation: automationFilter || undefined })
        .then((data) => { if (active) { setParties(data.parties || []); setTotal(data.total || 0); setPages(data.pages || 1); } })
        .catch((err) => { if (active) setError(err.message || 'Failed to load parties'); })
        .finally(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }, 250);
    return () => clearTimeout(timer);
  }, [page, search, status, automationFilter, refreshVersion]);

  function openAdd() { setEditing('new'); setForm({ ...EMPTY_PARTY, emails: [], mobiles: [] }); setFormErrors({}); }
  function openEdit(party) {
    const emails = contactList(party.emails, party.email, normalizeEmail);
    const mobiles = contactList(party.mobiles, party.mobile, normalizeMobile);
    setEditing(party);
    setForm({ ...EMPTY_PARTY, ...party, email: emails[0] || '', emails, mobile: mobiles[0] || '', mobiles, proposalAutomation: automationDefaults(party.proposalAutomation) });
    setFormErrors({});
  }
  async function openView(party) {
    setViewing(party); setLogs([]); setLogsLoading(true);
    try {
      const [profile, activity] = await Promise.all([
        partyService.getById(party._id || party.id),
        partyService.emailLogs(party._id || party.id),
      ]);
      setViewing(profile || party); setLogs(activity?.logs || []);
    } catch (err) { showToast(err.message || 'Failed to load party activity', 'error'); }
    finally { setLogsLoading(false); }
  }
  function validate() {
    const next = {};
    if (!form.companyName.trim()) next.companyName = 'Required';
    const emails = contactList(form.emails, form.email, normalizeEmail);
    const mobiles = contactList(form.mobiles, form.mobile, normalizeMobile);
    if (!emails.length) next.email = 'Add at least one email address';
    else if (emails.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) next.emails = 'Enter valid email addresses';
    if (mobiles.some((mobile) => !isIndianMobile(mobile))) next.mobiles = 'Enter valid Indian mobile numbers';
    const automation = automationDefaults(form.proposalAutomation);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(automation.sendTime)) next.sendTime = 'Use HH:mm format';
    if (!Number.isInteger(Number(automation.maxEmails)) || Number(automation.maxEmails) < 1) next.maxEmails = 'Enter a positive whole number';
    setFormErrors(next);
    return Object.keys(next).length === 0;
  }
  async function save() {
    if (!validate()) return;
    setSaving(true);
    try {
      const emails = contactList(form.emails, form.email, normalizeEmail);
      const mobiles = contactList(form.mobiles, form.mobile, normalizeMobile);
      const payload = { ...form, email: emails[0] || '', emails, mobile: mobiles[0] || '', mobiles };
      const saved = editing === 'new' ? await partyService.create(payload) : await partyService.update(editing._id || editing.id, payload);
      const savedId = saved?._id || saved?.id || editing?._id || editing?.id;
      if (savedId && !isEmployee) await partyService.updateAutomation(savedId, 'configure', { ...automationDefaults(payload.proposalAutomation), timezone: 'Asia/Kolkata' });
      setEditing(null); setPage(1); showToast(editing === 'new' ? 'Party added successfully' : 'Party updated successfully', 'success');
      const data = await partyService.list({ page: 1, limit: 12, q: search.trim() || undefined, status: status || undefined, automation: automationFilter || undefined });
      setParties(data.parties || []); setTotal(data.total || 0); setPages(data.pages || 1);
    } catch (err) { showToast(err.message || 'Failed to save party', 'error'); } finally { setSaving(false); }
  }
  async function toggleStatus(party) {
    try {
      await partyService.setStatus(party._id || party.id, party.status === 'active' ? 'inactive' : 'active');
      showToast('Party status updated', 'success');
      setParties((items) => status ? items.filter((item) => item._id !== party._id) : items.map((item) => item._id === party._id ? { ...item, status: item.status === 'active' ? 'inactive' : 'active' } : item));
    } catch (err) { showToast(err.message || 'Failed to update status', 'error'); }
  }

  function requestPermanentDelete(party) {
    if (!isAdmin) return;
    setPermanentDeleteTarget(party);
    setPermanentDeleteStep(1);
    setPermanentDeleteConfirmation('');
    setPermanentDeleteError('');
  }

  function closePermanentDelete() {
    if (permanentDeleteLoading || permanentDeleteInFlight.current) return;
    setPermanentDeleteTarget(null);
    setPermanentDeleteStep(1);
    setPermanentDeleteConfirmation('');
    setPermanentDeleteError('');
  }

  function continuePermanentDelete() {
    if (!isAdmin || !permanentDeleteTarget || permanentDeleteLoading || permanentDeleteInFlight.current) return;
    setPermanentDeleteConfirmation('');
    setPermanentDeleteError('');
    setPermanentDeleteStep(2);
  }

  async function confirmPermanentDelete() {
    const party = permanentDeleteTarget;
    if (!party || !isAdmin || permanentDeleteStep !== 2 || permanentDeleteConfirmation !== 'DELETE' || permanentDeleteLoading || permanentDeleteInFlight.current) return;
    const partyId = party._id || party.id;
    permanentDeleteInFlight.current = true;
    setPermanentDeleteLoading(true);
    setPermanentDeleteError('');
    try {
      await partyService.permanentlyDelete(partyId, { force: true });
      setPermanentDeleteTarget(null);
      setPermanentDeleteStep(1);
      setPermanentDeleteConfirmation('');
      if ((viewing?._id || viewing?.id) === partyId) setViewing(null);
      setTotal((count) => Math.max(0, count - 1));
      setPage((current) => current > 1 && parties.length === 1 ? current - 1 : current);
      setRefreshVersion((value) => value + 1);
      showToast('Party permanently deleted', 'success');
    } catch (err) {
      const dependencies = err.data?.error?.details?.dependencies;
      if (Array.isArray(dependencies) && dependencies.length) {
        const summary = dependencies.map((item) => `${item.count} ${item.type}`).join(', ');
        setPermanentDeleteError(`${err.data?.error?.message || 'Permanent deletion blocked.'} Linked records: ${summary}.`);
      } else {
        setPermanentDeleteError(err.data?.error?.message || err.message || 'Failed to permanently delete Party.');
      }
    } finally { permanentDeleteInFlight.current = false; setPermanentDeleteLoading(false); }
  }

  async function automationAction(action) {
    if (!viewing) return;
    try {
      const updated = await partyService.updateAutomation(viewing._id || viewing.id, action, { ...automationDefaults(viewing.proposalAutomation), timezone: 'Asia/Kolkata' });
      setViewing(updated);
      setParties((items) => items.map((item) => item._id === updated._id ? updated : item));
      const activity = await partyService.emailLogs(updated._id);
      setLogs(activity?.logs || []);
      showToast(action === 'pause' ? 'Proposal automation paused' : action === 'resume' ? 'Proposal automation resumed' : 'Proposal automation enabled', 'success');
    } catch (err) { showToast(err.message || 'Failed to update proposal automation', 'error'); }
  }

  function requestSend(party) {
    if (!party?.email?.trim()) {
      showToast('Email address required', 'error');
      return;
    }
    if (!sendingNow) {
      setEmailFormat(isAdmin ? 'first_time' : 'daily');
      setConfirmingSend(party);
    }
  }

  async function confirmSend() {
    const party = confirmingSend;
    if (!party || sendingNow || sendInFlight.current || !['first_time', 'daily'].includes(emailFormat)) return;
    sendInFlight.current = true;
    const partyId = party._id || party.id;
    setSendingNow(true);
    try {
      await partyService.sendNow(partyId, emailFormat);
      const [profile, activity] = await Promise.all([
        partyService.getById(partyId),
        partyService.emailLogs(partyId),
      ]);
      setParties((items) => items.map((item) => (item._id || item.id) === partyId ? (profile || item) : item));
      if (viewing && (viewing._id || viewing.id) === partyId) {
        setViewing(profile || viewing);
        setLogs(activity?.logs || []);
      }
      setConfirmingSend(null);
      showToast(`${emailFormat === 'first_time' ? 'First-Time / Introduction' : 'Daily'} email sent successfully to ${party.email}`, 'success');
    } catch (err) { showToast(err.message || 'Failed to send proposal email', 'error'); }
    finally { sendInFlight.current = false; setSendingNow(false); }
  }

  return (
    <div className={`${isEmployee ? 'employee-read-only ' : ''}max-w-7xl mx-auto`}>
      <PageHeader title="Party Management" subtitle={`${total} companies and prospects`} actions={<PrimaryButton onClick={openAdd}><Plus className="w-4 h-4" /> Add Party</PrimaryButton>} />
      <div className="bg-white rounded-xl border border-slate-200 p-3 mb-4 flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" /><input aria-label="Search parties" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search company, contact, email or mobile" className="form-input pl-9" /></div>
        <select aria-label="Party status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="form-select sm:w-40"><option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        <select aria-label="Automation filter" value={automationFilter} onChange={(e) => { setAutomationFilter(e.target.value); setPage(1); }} className="form-select sm:w-44"><option value="">All Email Activity</option><option value="active">Automation Active</option><option value="paused">Paused</option><option value="never-sent">Never Sent</option><option value="failed">Failed</option></select>
      </div>
      {error && <p role="alert" className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</p>}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? <p role="status" className="p-10 text-center text-sm text-slate-500">Loading parties…</p> : parties.length === 0 ? <EmptyState icon={<Building2 className="w-7 h-7" />} title="No parties found" description="Add a company or prospect to start your outreach list." action={<SecondaryButton onClick={openAdd}>Add Party</SecondaryButton>} /> : (
          <>
            <div className="hidden overflow-x-auto desktop:block">
              <table className="w-full text-sm"><thead className="bg-slate-50 text-slate-500 text-xs uppercase"><tr><th className="text-left px-4 py-3">Company</th><th className="text-left px-4 py-3">Contact</th><th className="text-left px-4 py-3">Email</th><th className="text-left px-4 py-3">Status</th><th className="text-left px-4 py-3">Automation</th><th className="text-left px-4 py-3">Last Sent</th><th className="text-left px-4 py-3">Next Send</th><th className="text-right px-4 py-3">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{parties.map((party) => { const automation = automationDefaults(party.proposalAutomation); const partyEmail = party.email?.trim(); return <tr key={party._id} className="hover:bg-slate-50"><td className="px-4 py-3 font-semibold text-slate-800">{party.companyName}</td><td className="px-4 py-3 text-slate-600">{party.contactPerson || '—'}</td><td className="px-4 py-3 text-slate-600">{party.email || '—'}</td><td className="px-4 py-3"><StatusBadge status={party.status} /></td><td className="px-4 py-3"><span className={`text-xs font-semibold ${automation.enabled ? 'text-emerald-700' : automation.pausedAt ? 'text-amber-700' : 'text-slate-400'}`}>{automation.enabled ? 'ON' : automation.pausedAt ? 'Paused' : 'OFF'}</span></td><td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{formatAutomationDate(automation.lastSentAt)}</td><td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{automation.enabled ? formatAutomationDate(automation.nextSendAt) : '\u2014'}</td><td className="px-4 py-3"><div className="flex justify-end gap-1"><button aria-label={`View ${party.companyName}`} title="View Party" className="icon-btn" onClick={() => openView(party)}><Eye className="w-4 h-4" /></button><button aria-label={`Send Proposal to ${party.companyName}`} title={partyEmail ? 'Send Proposal' : 'Email address required'} className="icon-btn" disabled={!partyEmail || sendingNow} onClick={() => requestSend(party)}><Mail className="w-4 h-4" /></button>{!isEmployee && <><button aria-label={`Edit ${party.companyName}`} title="Edit Party" className="icon-btn" onClick={() => openEdit(party)}><Pencil className="w-4 h-4" /></button><button aria-label={`${party.status === 'active' ? 'Deactivate' : 'Activate'} ${party.companyName}`} title={party.status === 'active' ? 'Deactivate Party' : 'Activate Party'} className="icon-btn" onClick={() => toggleStatus(party)}><Power className="w-4 h-4" /></button>{isAdmin && <button aria-label={`Permanently delete ${party.companyName}`} title="Permanently Delete" className="icon-btn text-red-600 hover:bg-red-50" onClick={() => requestPermanentDelete(party)}><Trash2 className="w-4 h-4" /></button>}</>}</div></td></tr>; })}</tbody></table>
            </div>
            <div className="grid gap-3 p-3 desktop:hidden">
              {parties.map((party) => <PartyCard key={party._id} party={party} isEmployee={isEmployee} isAdmin={isAdmin} sendingNow={sendingNow} onView={openView} onSend={requestSend} onEdit={openEdit} onToggleStatus={toggleStatus} onPermanentDelete={requestPermanentDelete} />)}
            </div>
          </>
        )}
      </div>
      {pages > 1 && <div className="flex flex-col gap-3 py-4 text-sm sm:flex-row sm:items-center sm:justify-between"><span className="text-slate-500">Page {page} of {pages}</span><div className="flex flex-wrap gap-2"><SecondaryButton className="min-h-11" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</SecondaryButton><SecondaryButton className="min-h-11" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</SecondaryButton></div></div>}

      <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add Party' : 'Edit Party'} size="lg"><PartyForm value={form} onChange={setForm} errors={formErrors} canConfigure={!isEmployee} /><div className="flex justify-end gap-2 px-6 pb-6"><SecondaryButton onClick={() => setEditing(null)}>Cancel</SecondaryButton><PrimaryButton disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save Party'}</PrimaryButton></div></Modal>
      <Modal isOpen={Boolean(viewing)} onClose={() => setViewing(null)} title="Party Profile" size="lg">
        {viewing && (() => {
          const automation = automationDefaults(viewing.proposalAutomation);
          const automationState = automation.enabled ? 'active' : automation.pausedAt ? 'paused' : 'disabled';
          return (
            <div className="p-6 space-y-5">
              <div className="min-w-0"><h3 className="break-words text-lg font-bold text-slate-800 [overflow-wrap:anywhere]">{viewing.companyName}</h3><StatusBadge status={viewing.status} /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Detail label="Contact Person" value={viewing.contactPerson} icon={<UserRound className="w-4 h-4" />} />
                <Detail label="Email" value={viewing.email} icon={<Mail className="w-4 h-4" />} />
                <Detail label="Mobile" value={viewing.mobile} icon={<Phone className="w-4 h-4" />} />
                <Detail label="GSTIN" value={viewing.gstin} icon={<Building2 className="w-4 h-4" />} />
                <Detail label="Address" value={[viewing.address, viewing.city, viewing.state].filter(Boolean).join(', ')} icon={<MapPin className="w-4 h-4" />} />
                <Detail label="Created" value={formatDate(viewing.createdAt)} icon={<Building2 className="w-4 h-4" />} />
              </div>
              <div className="border-t border-slate-100 pt-4">
                <h4 className="text-sm font-semibold text-slate-700">Proposal Email Automation</h4>
                <div className="grid grid-cols-1 gap-3 mt-3 text-sm sm:grid-cols-2">
                  <Detail label="State" value={automationState === 'active' ? 'Active' : automationState === 'paused' ? 'Paused' : 'Disabled'} icon={<Power className="w-4 h-4" />} />
                  <Detail label="Frequency" value={FREQUENCY_OPTIONS.find((option) => option.value === automation.frequency)?.label || automation.frequency} icon={<Building2 className="w-4 h-4" />} />
                  <Detail label="Send time" value={`${automation.sendTime} (${automation.timezone})`} icon={<Building2 className="w-4 h-4" />} />
                  <Detail label="Maximum emails" value={automation.maxEmails} icon={<Mail className="w-4 h-4" />} />
                  <Detail label="Emails sent" value={automation.emailsSent || 0} icon={<Mail className="w-4 h-4" />} />
                  <Detail label="Last sent" value={formatAutomationDate(automation.lastSentAt)} icon={<Mail className="w-4 h-4" />} />
                  <Detail label="Next scheduled" value={formatAutomationDate(automation.nextSendAt)} icon={<Mail className="w-4 h-4" />} />
                </div>
                <div className="flex flex-wrap gap-2 mt-4">
                  {!isEmployee && automationState === 'disabled' && <PrimaryButton onClick={() => automationAction('enable')}>Enable</PrimaryButton>}
                  {!isEmployee && automationState === 'active' && <SecondaryButton onClick={() => automationAction('pause')}>Pause</SecondaryButton>}
                  {!isEmployee && automationState === 'paused' && <PrimaryButton onClick={() => automationAction('resume')}>Resume</PrimaryButton>}
                  {!viewing.email?.trim() && <span className="self-center text-xs text-amber-700">Email address required</span>}
                  <SecondaryButton disabled={sendingNow || !viewing.email?.trim()} onClick={() => requestSend(viewing)}>{sendingNow ? 'Sending…' : 'Send Proposal'}</SecondaryButton>
                </div>
              </div>
              <div className="border-t border-slate-100 pt-4">
                <h4 className="text-sm font-semibold text-slate-700">Proposal Email Activity</h4>
                {logsLoading ? <p className="text-xs text-slate-500 mt-3">Loading activity…</p> : logs.length === 0 ? <p className="text-xs text-slate-500 mt-3">No proposal email activity yet.</p> : <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">{logs.map((log) => { const recipients = Array.isArray(log.recipientEmails) && log.recipientEmails.length ? log.recipientEmails : (log.recipientEmail ? [log.recipientEmail] : []); return <div key={log._id} className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs"><div><p className="font-semibold text-slate-700">{formatAutomationDate(log.timestamp)} — <span className={log.status === 'sent' ? 'text-emerald-700' : 'text-rose-700'}>{log.status === 'sent' ? 'Sent' : 'Failed'}</span></p><p className="text-slate-500">{log.trigger === 'scheduled' ? 'Scheduled' : 'Manual'}{log.emailFormat ? ` · ${log.emailFormat === 'first_time' ? 'First-Time / Introduction' : 'Daily'}` : ''}{recipients.length ? ` · ${recipients.join(', ')}` : ''}</p>{log.failureReason && <p className="text-rose-600 mt-0.5">{log.failureReason}</p>}</div></div>; })}</div>}
              </div>
              {viewing.notes && <div className="min-w-0 border-t border-slate-100 pt-4"><p className="text-xs font-semibold uppercase text-slate-400">Notes</p><p className="mt-1 break-words whitespace-pre-wrap text-sm text-slate-700 [overflow-wrap:anywhere]">{viewing.notes}</p></div>}
              {!isEmployee && <div className="flex flex-wrap justify-between gap-2">{isAdmin && <DangerButton className="min-h-11" onClick={() => requestPermanentDelete(viewing)}><Trash2 className="w-4 h-4 shrink-0" /> Permanently Delete</DangerButton>}<SecondaryButton className="min-h-11" onClick={() => { setViewing(null); openEdit(viewing); }}><Pencil className="w-4 h-4" /> Edit</SecondaryButton></div>}
            </div>
          );
        })()}
      </Modal>
      <Modal isOpen={isAdmin && Boolean(permanentDeleteTarget) && permanentDeleteStep === 1} onClose={closePermanentDelete} title="Permanently Delete Party?" size="sm">
        {isAdmin && permanentDeleteTarget && permanentDeleteStep === 1 && <div className="p-6 space-y-4">
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <p className="break-words [overflow-wrap:anywhere]">The Party master record will be permanently removed. This action cannot be undone.</p>
            <p className="mt-2">Historical Loads, proposal email history, and stored historical snapshots will remain where available.</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700"><p><strong>Company:</strong> {permanentDeleteTarget.companyName || '—'}</p>{permanentDeleteTarget.contactPerson && <p><strong>Contact:</strong> {permanentDeleteTarget.contactPerson}</p>}</div>
          <div className="flex flex-wrap justify-end gap-2"><SecondaryButton disabled={permanentDeleteLoading} onClick={closePermanentDelete}>Cancel</SecondaryButton><DangerButton disabled={permanentDeleteLoading} onClick={continuePermanentDelete}>Continue</DangerButton></div>
        </div>}
      </Modal>

      <Modal isOpen={isAdmin && Boolean(permanentDeleteTarget) && permanentDeleteStep === 2} onClose={closePermanentDelete} title="Verify Permanent Deletion" size="sm">
        {isAdmin && permanentDeleteTarget && permanentDeleteStep === 2 && <div className="p-6 space-y-4">
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>You are deleting this Party master record. Historical Loads and proposal email history will remain.</p><p className="mt-2"><strong>{permanentDeleteTarget.companyName || '—'}</strong>{permanentDeleteTarget.contactPerson ? ` · ${permanentDeleteTarget.contactPerson}` : ''}</p></div>
          {permanentDeleteError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{permanentDeleteError}</p>}
          <label className="block text-sm font-medium text-slate-700">Type DELETE to confirm
            <input aria-label="Type DELETE to confirm Party deletion" value={permanentDeleteConfirmation} onChange={(event) => setPermanentDeleteConfirmation(event.target.value)} className="form-input mt-1" autoComplete="off" />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <SecondaryButton disabled={permanentDeleteLoading} onClick={closePermanentDelete}>Cancel</SecondaryButton>
            <DangerButton disabled={permanentDeleteLoading || permanentDeleteConfirmation !== 'DELETE'} onClick={confirmPermanentDelete}>Permanently Delete</DangerButton>
          </div>
        </div>}
      </Modal>
      <Modal isOpen={Boolean(confirmingSend)} onClose={() => { if (!sendingNow) setConfirmingSend(null); }} title="Select Email Format" size="sm">
        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-600">Send to <strong className="text-slate-800">{confirmingSend?.email}</strong>?</p>
          {confirmingSend?.companyName && <p className="text-xs text-slate-500">Company: {confirmingSend.companyName}</p>}
          <fieldset disabled={sendingNow} className="space-y-2">
            <legend className="mb-2 text-sm font-semibold text-slate-700">Choose the email format</legend>
            {isAdmin && <label className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${emailFormat === 'first_time' ? 'border-navy-500 bg-navy-50' : 'border-slate-200'}`}>
              <input type="radio" name="party-email-format" value="first_time" checked={emailFormat === 'first_time'} onChange={() => setEmailFormat('first_time')} className="mt-1" />
              <span><span className="block text-sm font-semibold text-slate-800">Format 1 - First-Time / Introduction</span><span className="mt-1 block text-xs text-slate-600">Attachments: Company Profile + KYC Documents</span></span>
            </label>}
            <label className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${emailFormat === 'daily' ? 'border-navy-500 bg-navy-50' : 'border-slate-200'}`}>
              <input type="radio" name="party-email-format" value="daily" checked={emailFormat === 'daily'} onChange={() => setEmailFormat('daily')} className="mt-1" />
              <span><span className="block text-sm font-semibold text-slate-800">Format 2 - Daily Email</span><span className="mt-1 block text-xs text-slate-600">Company Profile only</span></span>
            </label>
          </fieldset>
          <div className="flex justify-end gap-2">
            <SecondaryButton disabled={sendingNow} onClick={() => setConfirmingSend(null)}>Cancel</SecondaryButton>
            <PrimaryButton disabled={sendingNow || !emailFormat} onClick={confirmSend}>{sendingNow ? 'Sending…' : 'Send Email'}</PrimaryButton>
          </div>
        </div>
      </Modal>
    </div>
  );
}
