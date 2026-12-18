import React, { useContext, useEffect, useState } from 'react';
import { KeyRound, Pencil, Plus, Power, Search, UserRound } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { FormInput, FormSelect } from '../components/FormFields';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import { ToastContext } from '../layouts/AppLayout';
import { employeeService } from '../services/employeeService';

const EMPTY = { name: '', username: '', email: '', mobile: '', status: 'active', canManageBrokers: false, password: '', confirmPassword: '' };
const date = (value) => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

function EmployeeCard({ employee, onEdit, onResetPassword, onToggle }) {
  return <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex min-w-0 items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="break-words text-base font-semibold text-slate-800 [overflow-wrap:anywhere]">{employee.name}</h2>
        <p className="mt-1 break-all font-mono text-xs text-slate-600">{employee.username}</p>
      </div>
      <StatusBadge status={employee.status} />
    </div>
    <div className="mt-3 grid min-w-0 gap-2 border-t border-slate-100 pt-3 text-sm">
      {employee.email && <p className="break-all text-slate-700"><span className="font-medium text-slate-500">Email: </span>{employee.email}</p>}
      {employee.mobile && <p className="break-words text-slate-700"><span className="font-medium text-slate-500">Mobile: </span>{employee.mobile}</p>}
      <p className="text-xs text-slate-600"><span className="font-medium text-slate-500">Last login: </span>{date(employee.lastLoginAt)}</p>
      <p className="text-xs text-slate-600"><span className="font-medium text-slate-500">Created: </span>{date(employee.createdAt)}</p>
      <p className="text-xs text-slate-600"><span className="font-medium text-slate-500">Broker Management: </span>{employee.canManageBrokers ? 'Enabled' : 'Disabled'}</p>
    </div>
    <div className="mt-3 flex min-w-0 flex-wrap gap-2 border-t border-slate-100 pt-3">
      <SecondaryButton className="min-h-11" onClick={() => onEdit(employee)}><Pencil className="h-4 w-4" /> Edit</SecondaryButton>
      <SecondaryButton className="min-h-11" onClick={() => onResetPassword(employee)}><KeyRound className="h-4 w-4" /> Reset Password</SecondaryButton>
      <SecondaryButton className="min-h-11" onClick={() => onToggle(employee)}><Power className="h-4 w-4" /> {employee.status === 'active' ? 'Deactivate' : 'Activate'}</SecondaryButton>
    </div>
  </article>;
}

function EmployeeManagement() {
  const showToast = useContext(ToastContext);
  const [employees, setEmployees] = useState([]);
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
      const data = await employeeService.list({ page, limit: 12, q: search.trim() || undefined, status: status || undefined });
      setEmployees(data.employees || []); setTotal(data.total || 0); setPages(data.pages || 1);
    } catch (error) { showToast(error.message || 'Failed to load employees', 'error'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [page, search, status]);

  function openCreate() { setEditing('new'); setForm(EMPTY); setErrors({}); }
  function openEdit(employee) { setEditing(employee); setForm({ ...EMPTY, ...employee, password: '', confirmPassword: '' }); setErrors({}); }
  function validate(includePassword) {
    const next = {};
    if (!form.name.trim()) next.name = 'Required';
    if (!/^[a-z0-9._-]{3,64}$/.test(form.username.trim().toLowerCase())) next.username = 'Use 3-64 letters, numbers, dots, underscores or hyphens';
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Enter a valid email';
    if (form.mobile && !/^[6-9]\d{9}$/.test(form.mobile.trim())) next.mobile = 'Enter a valid 10-digit Indian mobile';
    if (includePassword && (!/^(?=.*[A-Za-z])(?=.*\d).{8,128}$/.test(form.password))) next.password = '8-128 characters with a letter and number';
    if (includePassword && form.password !== form.confirmPassword) next.confirmPassword = 'Passwords do not match';
    setErrors(next); return Object.keys(next).length === 0;
  }
  async function save() {
    if (!validate(editing === 'new')) return;
    setSaving(true);
    try {
      const payload = { name: form.name, username: form.username, email: form.email, mobile: form.mobile, status: form.status, canManageBrokers: form.canManageBrokers === true };
      if (editing === 'new') await employeeService.create({ ...payload, password: form.password });
      else await employeeService.update(editing.id || editing._id, payload);
      setEditing(null); showToast(editing === 'new' ? 'Employee created successfully' : 'Employee updated successfully', 'success'); await load();
    } catch (error) { showToast(error.message || 'Failed to save employee', 'error'); }
    finally { setSaving(false); }
  }
  async function toggle(employee) {
    try { await employeeService.setStatus(employee.id || employee._id, employee.status === 'active' ? 'inactive' : 'active'); showToast('Employee status updated', 'success'); await load(); }
    catch (error) { showToast(error.message || 'Failed to update status', 'error'); }
  }
  async function resetPassword() {
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,128}$/.test(resetForm.password) || resetForm.password !== resetForm.confirmPassword) { setErrors({ password: 'Use 8-128 characters with a letter and number', confirmPassword: 'Passwords do not match' }); return; }
    setSaving(true);
    try { await employeeService.resetPassword(resetting.id || resetting._id, resetForm.password); setResetting(null); showToast('Employee password reset successfully', 'success'); }
    catch (error) { showToast(error.message || 'Failed to reset password', 'error'); }
    finally { setSaving(false); }
  }

  return <div className="max-w-7xl mx-auto">
    <PageHeader title="Employee Management" subtitle={`${total} employee accounts`} actions={<PrimaryButton onClick={openCreate}><Plus className="w-4 h-4" /> Add Employee</PrimaryButton>} />
    <div className="bg-white rounded-xl border border-slate-200 p-3 mb-4 flex flex-col sm:flex-row gap-2"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" /><input aria-label="Search employees" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search name, username, email or mobile" className="form-input pl-9" /></div><select aria-label="Employee status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="form-select sm:w-40"><option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">{loading ? <p role="status" className="p-10 text-center text-sm text-slate-500">Loading employees…</p> : employees.length === 0 ? <EmptyState icon={<UserRound className="w-7 h-7" />} title="No employees found" description="Create an employee account for future controlled access." action={<SecondaryButton onClick={openCreate}>Add Employee</SecondaryButton>} /> : <>
      <div className="hidden overflow-x-auto desktop:block"><table className="w-full text-sm"><thead className="bg-slate-50 text-slate-500 text-xs uppercase"><tr><th className="text-left px-4 py-3">Name</th><th className="text-left px-4 py-3">Username</th><th className="text-left px-4 py-3">Email</th><th className="text-left px-4 py-3">Mobile</th><th className="text-left px-4 py-3">Status</th><th className="text-left px-4 py-3">Broker Management</th><th className="text-left px-4 py-3">Last Login</th><th className="text-left px-4 py-3">Created</th><th className="text-right px-4 py-3">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{employees.map((employee) => <tr key={employee.id} className="hover:bg-slate-50"><td className="px-4 py-3 font-semibold text-slate-800">{employee.name}</td><td className="px-4 py-3 text-slate-600 font-mono text-xs">{employee.username}</td><td className="px-4 py-3 text-slate-600">{employee.email || '—'}</td><td className="px-4 py-3 text-slate-600">{employee.mobile || '—'}</td><td className="px-4 py-3"><StatusBadge status={employee.status} /></td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${employee.canManageBrokers ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{employee.canManageBrokers ? 'Enabled' : 'Disabled'}</span></td><td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{date(employee.lastLoginAt)}</td><td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{date(employee.createdAt)}</td><td className="px-4 py-3"><div className="flex justify-end gap-1"><button className="icon-btn" aria-label={`Edit ${employee.name}`} onClick={() => openEdit(employee)}><Pencil className="w-4 h-4" /></button><button className="icon-btn" aria-label={`Reset password for ${employee.name}`} onClick={() => { setResetting(employee); setResetForm({ password: '', confirmPassword: '' }); setErrors({}); }}><KeyRound className="w-4 h-4" /></button><button className="icon-btn" aria-label={`${employee.status === 'active' ? 'Deactivate' : 'Activate'} ${employee.name}`} onClick={() => toggle(employee)}><Power className="w-4 h-4" /></button></div></td></tr>)}</tbody></table></div>
      <div className="grid gap-3 p-3 desktop:hidden">{employees.map((employee) => <EmployeeCard key={employee.id || employee._id} employee={employee} onEdit={openEdit} onResetPassword={(item) => { setResetting(item); setResetForm({ password: '', confirmPassword: '' }); setErrors({}); }} onToggle={toggle} />)}</div>
    </>}</div>
    {pages > 1 && <div className="flex flex-col gap-3 py-4 text-sm sm:flex-row sm:items-center sm:justify-between"><span className="text-slate-500">Page {page} of {pages}</span><div className="flex flex-wrap gap-2"><SecondaryButton className="min-h-11" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</SecondaryButton><SecondaryButton className="min-h-11" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</SecondaryButton></div></div>}
    <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Create Employee' : 'Edit Employee'} size="lg"><div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-6"><FormInput id="employee-name" label="Employee Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} /><FormInput id="employee-username" label="Username" required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} error={errors.username} /><FormInput id="employee-email" label="Email (optional)" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} /><FormInput id="employee-mobile" label="Mobile (optional)" type="tel" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} error={errors.mobile} /><FormSelect id="employee-status" label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} className="sm:col-span-2" /><label className="sm:col-span-2 flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm"><input aria-label="Broker Management permission" type="checkbox" checked={form.canManageBrokers === true} onChange={(e) => setForm({ ...form, canManageBrokers: e.target.checked })} className="mt-0.5" /><span><span className="block font-semibold text-slate-800">Broker Management</span><span className="block text-xs text-slate-500">Allow this Employee to edit Brokers, add Vehicles, and activate or deactivate Brokers. Maximum 3 updates per Broker.</span></span></label>{editing === 'new' && <><FormInput id="employee-password" label="Initial Password" required type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} /><FormInput id="employee-confirm-password" label="Confirm Password" required type="password" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} error={errors.confirmPassword} /></>}</div><div className="flex justify-end gap-2 px-6 pb-6"><SecondaryButton onClick={() => setEditing(null)}>Cancel</SecondaryButton><PrimaryButton disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save Employee'}</PrimaryButton></div></Modal>
    <Modal isOpen={Boolean(resetting)} onClose={() => setResetting(null)} title="Reset Employee Password" size="sm"><div className="p-6 space-y-4"><p className="text-sm text-slate-600">Set a new password for <strong>{resetting?.name}</strong>. Existing employee sessions will be invalidated.</p><FormInput id="reset-password" label="New Password" required type="password" value={resetForm.password} onChange={(e) => setResetForm({ ...resetForm, password: e.target.value })} error={errors.password} /><FormInput id="reset-confirm-password" label="Confirm Password" required type="password" value={resetForm.confirmPassword} onChange={(e) => setResetForm({ ...resetForm, confirmPassword: e.target.value })} error={errors.confirmPassword} /></div><div className="flex justify-end gap-2 px-6 pb-6"><SecondaryButton onClick={() => setResetting(null)}>Cancel</SecondaryButton><PrimaryButton disabled={saving} onClick={resetPassword}>Reset Password</PrimaryButton></div></Modal>
  </div>;
}

export default EmployeeManagement;
