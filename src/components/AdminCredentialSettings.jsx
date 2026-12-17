import React from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ToastContext } from '../layouts/AppLayout';
import { api } from '../services/api';
import { adminCredentialErrorMessage, buildAdminCredentialPayload } from '../utils/adminCredentials.mjs';

export default function AdminCredentialSettings() {
  const { admin, updateAdminProfile } = useAuth();
  const showToast = React.useContext(ToastContext);
  const [username, setUsername] = React.useState(admin?.username || '');
  const [email, setEmail] = React.useState(admin?.email || '');
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmNewPassword, setConfirmNewPassword] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => { setUsername(admin?.username || ''); setEmail(admin?.email || ''); }, [admin?.username, admin?.email]);

  async function save(event) {
    event.preventDefault();
    const result = buildAdminCredentialPayload({ username, currentUsername: admin?.username || '', email, currentEmail: admin?.email || '', currentPassword, newPassword, confirmNewPassword });
    if (result.error) { showToast(result.error, 'error'); return; }
    setSaving(true);
    try {
      const response = await api.updateAdminCredentials(result.payload);
      const updatedUser = response?.user || {};
      setUsername(updatedUser.username || '');
      setEmail(updatedUser.email || '');
      updateAdminProfile({ username: updatedUser.username || '', email: updatedUser.email || '' });
      setCurrentPassword(''); setNewPassword(''); setConfirmNewPassword('');
      showToast('Login credentials updated successfully.', 'success');
    } catch (error) { showToast(adminCredentialErrorMessage(error), 'error'); }
    finally { setSaving(false); }
  }

  return (
    <section className="card mobile-pad p-6" aria-labelledby="my-admin-credentials-title">
      <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-100">
        <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center"><KeyRound className="w-5 h-5 text-blue-600" /></div>
        <div className="min-w-0">
          <h2 id="my-admin-credentials-title" className="text-sm font-semibold text-slate-800">My Login Credentials</h2>
          <p className="text-xs text-slate-400 mt-1">Set or change your Admin User ID, email and login password.</p>
        </div>
      </div>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block min-w-0 text-xs font-semibold text-slate-700">Username / User ID
            <input type="text" name="admin-username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={64} value={username} onChange={(event) => setUsername(event.target.value)} placeholder="e.g. veerhanuman" disabled={saving} className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-800 placeholder:text-slate-400 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-100 disabled:opacity-60" />
          </label>
          <label className="block min-w-0 text-xs font-semibold text-slate-700">Email Address
            <input type="email" name="admin-email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} required disabled={saving} className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-800 placeholder:text-slate-400 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-100 disabled:opacity-60" />
          </label>
          <label className="block min-w-0 text-xs font-semibold text-slate-700">Current Password
            <input type="password" name="admin-current-password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required disabled={saving} className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-800 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-100 disabled:opacity-60" />
          </label>
          <label className="block min-w-0 text-xs font-semibold text-slate-700">New Password <span className="font-normal text-slate-400">(optional)</span>
            <input type="password" name="admin-new-password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} disabled={saving} className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-800 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-100 disabled:opacity-60" />
          </label>
          <label className="block min-w-0 text-xs font-semibold text-slate-700">Confirm New Password
            <input type="password" name="admin-confirm-password" autoComplete="new-password" value={confirmNewPassword} onChange={(event) => setConfirmNewPassword(event.target.value)} required={Boolean(newPassword)} disabled={saving} className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-800 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-100 disabled:opacity-60" />
          </label>
        </div>
        <button type="submit" disabled={saving} className="btn-primary flex min-h-11 w-full items-center justify-center gap-2 px-4 sm:w-auto disabled:cursor-not-allowed disabled:opacity-60">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}{saving ? 'Saving…' : 'Save Login Credentials'}
        </button>
      </form>
    </section>
  );
}
