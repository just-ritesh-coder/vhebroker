import React, { useContext, useEffect, useState } from 'react';
import { KeyRound, Pencil, Plus, Power, Search, Shield } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import AdminCredentialSettings from '../components/AdminCredentialSettings';
import { FormInput } from '../components/FormFields';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import { ToastContext } from '../layouts/AppLayout';
import { useAuth } from '../context/AuthContext';
import { adminService } from '../services/adminService';

const EMPTY = { name: '', username: '', email: '', password: '', confirmPassword: '' };
const date = (value) => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const idOf = (admin) => String(admin?.id || admin?._id || '');

export default function AdminManagement() {
  const showToast = useContext(ToastContext);
  const { admin: currentAdmin } = useAuth();
  const [admins, setAdmins] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [resetting, setResetting] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [resetForm, setResetForm] = useState({ password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const data = await adminService.list({ page, limit: 12, q: search.trim() || undefined, status: status || undefined });
      setAdmins(data.admins || []); setTotal(data.total || 0); setPages(data.pages || 1);
    } catch (error) { showToast(error.message || 'Failed to load Admin accounts', 'error'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [page, search, status]);

  function openCreate() { setEditing('new'); setForm(EMPTY); setErrors({}); }
  function openEdit(admin) { if (idOf(admin) === idOf(currentAdmin)) return; setEditing(admin); setForm({ ...EMPTY, ...admin, password: '', confirmPassword: '' }); setErrors({}); }
  function validate(includePassword) {
    const next = {};
    if (!form.name.trim()) next.name = 'Required';
    if (!/^[a-z0-9._-]{3,64}$/.test(form.username.trim().toLowerCase())) next.username = 'Use 3-64 letters, numbers, dots, underscores or hyphens';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Enter a valid email';
    if (includePassword && (form.password.length < 4 || form.password.length > 128)) next.password = 'Use 4-128 characters';
    if (includePassword && form.password !== form.confirmPassword) next.confirmPassword = 'Passwords do not match';
    setErrors(next); return Object.keys(next).length === 0;
  }
  async function save() {
    if (!validate(editing === 'new')) return;
    setSaving(true);
    const payload = { name: form.name.trim(), username: form.username.trim().toLowerCase(), email: form.email.trim().toLowerCase() };
    try {
      if (editing === 'new') await adminService.create({ ...payload, password: form.password });
      else await adminService.update(idOf(editing), payload);
      const created = editing === 'new';
      setEditing(null); showToast(created ? 'Admin account created successfully' : 'Admin account updated successfully', 'success'); await load();
    } catch (error) { showToast(error.message || 'Failed to save Admin account', 'error'); }
    finally { setSaving(false); }
  }
  async function toggle(admin) {
    try {
      await adminService.setStatus(idOf(admin), !admin.isActive);
      showToast(`Admin ${admin.isActive ? 'deactivated' : 'activated'} successfully`, 'success'); await load();
    } catch (error) { showToast(error.message || 'Failed to update Admin status', 'error'); }
  }
  async function resetPassword() {
    if (resetForm.password.length < 4 || resetForm.password.length > 128) { setErrors({ password: 'Use 4-128 characters' }); return; }
    if (resetForm.password !== resetForm.confirmPassword) { setErrors({ confirmPassword: 'Passwords do not match' }); return; }
    setSaving(true);
    try {
      await adminService.resetPassword(idOf(resetting), resetForm.password);
      setResetting(null); showToast('Admin password reset; existing sessions were revoked', 'success');
    } catch (error) { showToast(error.message || 'Failed to reset Admin password', 'error'); }
    finally { setSaving(false); }
  }

  return <div className="max-w-7xl mx-auto space-y-6">
    <PageHeader title="Admin Management" subtitle={`${total} Admin account${total === 1 ? '' : 's'}`} actions={<PrimaryButton onClick={openCreate}><Plus className="w-4 h-4" /> Add Admin</PrimaryButton>} />
    <AdminCredentialSettings />
    <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row gap-2">
      <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" /><input aria-label="Search Admin accounts" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search name, username or email" className="form-input pl-9" /></div>
      <select aria-label="Admin status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="form-select sm:w-40"><option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
    </div>
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {loading ? <p role="status" className="p-10 text-center text-sm text-slate-500">Loading Admin accounts…</p>
        : admins.length === 0 ? <EmptyState icon={<Shield className="w-7 h-7" />} title="No Admin accounts found" description="Add an Admin account with a unique User ID and email." action={<SecondaryButton onClick={openCreate}>Add Admin</SecondaryButton>} />
          : <>
            <div className="hidden md:block overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-slate-500 text-xs uppercase"><tr><th className="text-left px-4 py-3">Name</th><th className="text-left px-4 py-3">User ID</th><th className="text-left px-4 py-3">Email</th><th className="text-left px-4 py-3">Status</th><th className="text-left px-4 py-3">Last Login</th><th className="text-right px-4 py-3">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{admins.map((item) => { const self = idOf(item) === idOf(currentAdmin); return <tr key={idOf(item)} className="hover:bg-slate-50"><td className="px-4 py-3 font-semibold text-slate-800">{item.name}{self && <span className="ml-2 text-xs font-normal text-blue-600">You</span>}</td><td className="px-4 py-3 text-slate-600 font-mono text-xs">{item.username || '—'}</td><td className="px-4 py-3 text-slate-600">{item.email}</td><td className="px-4 py-3"><StatusBadge status={item.isActive ? 'active' : 'inactive'} /></td><td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{date(item.lastLoginAt)}</td><td className="px-4 py-3"><div className="flex justify-end gap-1"><button className="icon-btn" aria-label={`Edit ${item.name}`} disabled={self} title={self ? 'Use My Login Credentials to update your own credentials' : undefined} onClick={() => openEdit(item)}><Pencil className="w-4 h-4" /></button><button className="icon-btn" aria-label={`Reset password for ${item.name}`} disabled={self} title={self ? 'Use My Login Credentials for your own password' : undefined} onClick={() => { setResetting(item); setResetForm({ password: '', confirmPassword: '' }); setErrors({}); }}><KeyRound className="w-4 h-4" /></button><button className="icon-btn" aria-label={`${item.isActive ? 'Deactivate' : 'Activate'} ${item.name}`} disabled={self && item.isActive} title={self && item.isActive ? 'You cannot deactivate your own account' : undefined} onClick={() => toggle(item)}><Power className="w-4 h-4" /></button></div></td></tr>; })}</tbody></table></div>
            <div className="divide-y divide-slate-100 md:hidden">{admins.map((item) => { const self = idOf(item) === idOf(currentAdmin); return <article key={idOf(item)} className="space-y-3 p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words font-semibold text-slate-800">{item.name}{self && <span className="ml-2 text-xs font-normal text-blue-600">You</span>}</h3><p className="break-all text-xs font-mono text-slate-500">{item.username || 'No User ID'}</p><p className="break-all text-sm text-slate-600">{item.email}</p></div><StatusBadge status={item.isActive ? 'active' : 'inactive'} /></div><p className="text-xs text-slate-500">Last login: {date(item.lastLoginAt)}</p><div className="flex flex-wrap gap-2"><SecondaryButton className="min-h-11" disabled={self} title={self ? 'Use My Login Credentials to update your own credentials' : undefined} onClick={() => openEdit(item)}><Pencil className="w-4 h-4" /> Edit</SecondaryButton><SecondaryButton className="min-h-11" disabled={self} onClick={() => { setResetting(item); setResetForm({ password: '', confirmPassword: '' }); setErrors({}); }}><KeyRound className="w-4 h-4" /> Reset Password</SecondaryButton><SecondaryButton className="min-h-11" disabled={self && item.isActive} onClick={() => toggle(item)}><Power className="w-4 h-4" /> {item.isActive ? 'Deactivate' : 'Activate'}</SecondaryButton></div></article>; })}</div>
          </>}
    </div>
    {pages > 1 && <div className="flex items-center justify-between py-2 text-sm"><span className="text-slate-500">Page {page} of {pages}</span><div className="flex gap-2"><SecondaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</SecondaryButton><SecondaryButton disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</SecondaryButton></div></div>}

    <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Create Admin' : 'Edit Admin'} size="lg">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-6"><FormInput id="admin-name" label="Admin Name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} error={errors.name} /><FormInput id="admin-username" label="User ID" required value={form.username} autoCapitalize="none" onChange={(event) => setForm({ ...form, username: event.target.value.toLowerCase() })} error={errors.username} /><FormInput id="admin-email" label="Email" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} error={errors.email} />{editing === 'new' && <><FormInput id="admin-initial-password" label="Initial Password (minimum 4 characters)" required type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} error={errors.password} /><FormInput id="admin-confirm-password" label="Confirm Password" required type="password" value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} error={errors.confirmPassword} /></>}</div>
      <div className="flex justify-end gap-2 px-6 pb-6"><SecondaryButton onClick={() => setEditing(null)}>Cancel</SecondaryButton><PrimaryButton disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save Admin'}</PrimaryButton></div>
    </Modal>
    <Modal isOpen={Boolean(resetting)} onClose={() => setResetting(null)} title="Reset Admin Password" size="sm"><div className="p-6 space-y-4"><p className="text-sm text-slate-600">Set a new password for <strong>{resetting?.name}</strong>. Their existing sessions will be revoked.</p><FormInput id="admin-reset-password" label="New Password (minimum 4 characters)" required type="password" value={resetForm.password} onChange={(event) => setResetForm({ ...resetForm, password: event.target.value })} error={errors.password} /><FormInput id="admin-reset-confirm" label="Confirm Password" required type="password" value={resetForm.confirmPassword} onChange={(event) => setResetForm({ ...resetForm, confirmPassword: event.target.value })} error={errors.confirmPassword} /></div><div className="flex justify-end gap-2 px-6 pb-6"><SecondaryButton onClick={() => setResetting(null)}>Cancel</SecondaryButton><PrimaryButton disabled={saving} onClick={resetPassword}>Reset Password</PrimaryButton></div></Modal>
  </div>;
}
