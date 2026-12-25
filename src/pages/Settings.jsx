import React from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Shield, Truck, UserCheck, Cloud, RefreshCw, UsersRound } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { SecondaryButton } from '../components/Buttons';
import { useAuth } from '../context/AuthContext';
import { request } from '../services/api';
import { getAppInfo, isAndroid, watchAndroidApp } from '../services/platform.mjs';
import { version as appVersion } from '../../package.json';
import { session } from '../services/session.mjs';

export default function Settings() {
  const { admin } = useAuth();
  const navigate = useNavigate();
  const { online } = useOutletContext();
  const [appInfo, setAppInfo] = React.useState({});
  const [health, setHealth] = React.useState({ backend: 'Checking…', database: 'Checking…' });
  const [healthCheck, setHealthCheck] = React.useState(0);
  const [biometricAvailable, setBiometricAvailable] = React.useState(false);
  const [biometricEnabled, setBiometricEnabled] = React.useState(false);
  const [biometricBusy, setBiometricBusy] = React.useState(false);
  const [biometricMessage, setBiometricMessage] = React.useState('');
  const refreshHealth = () => setHealthCheck(current => current + 1);

  React.useEffect(() => {
    let active = true;
    getAppInfo().then(info => { if (active) setAppInfo(info); }).catch(() => {});
    return () => { active = false; };
  }, []);

  React.useEffect(() => {
    return watchAndroidApp('resume', () => setHealthCheck(current => current + 1));
  }, []);

  React.useEffect(() => {
    if (!isAndroid) return undefined;
    let active = true;
    Promise.all([session.biometricStatus(), session.biometricEnabled()]).then(([status, enabled]) => {
      if (active) { setBiometricAvailable(Boolean(status?.available)); setBiometricEnabled(Boolean(enabled)); }
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const toggleBiometric = async () => {
    setBiometricBusy(true);
    setBiometricMessage('');
    try {
      if (biometricEnabled) {
        await session.disableBiometric();
        setBiometricEnabled(false);
        setBiometricMessage('Biometric login disabled on this device.');
      } else {
        await session.enableBiometric();
        setBiometricEnabled(true);
        setBiometricMessage('Biometric login enabled on this device.');
      }
    } catch (error) {
      setBiometricMessage(error?.message || 'Biometric authentication was not completed.');
    } finally { setBiometricBusy(false); }
  };

  React.useEffect(() => {
    let active = true;
    async function checkHealth() {
      if (!online) {
        if (active) setHealth({ backend: 'Device offline', database: 'Unknown' });
        return;
      }
      if (!active) return;
      setHealth({ backend: 'Checking…', database: 'Checking…' });
      try {
        const { data } = await request('/health');
        const database = typeof data?.database === 'string' ? data.database : data?.database?.status;
        const databaseLabel = new Map([
          ['connected', 'Connected'], ['disconnected', 'Disconnected'],
          ['unconfigured', 'Not configured'], ['connecting', 'Connecting'],
        ]).get(database);
        if (active) setHealth({
          backend: data?.status === 'healthy' ? 'Healthy' : 'Status unknown',
          database: databaseLabel || 'Unknown',
        });
      } catch (error) {
        if (active) setHealth({ backend: error.status ? 'Service unavailable' : 'Unreachable', database: 'Unknown' });
      }
    }
    void checkHealth();
    return () => { active = false; };
  }, [online, healthCheck]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & System Information"
        subtitle="Operational profile, cloud database status, and active operator session"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Organization & Active Session */}
        <div className="lg:col-span-2 space-y-6">
          {/* Active Administrator Account */}
          {isAndroid && biometricAvailable && (
            <div className="card mobile-pad p-6 border-blue-200 bg-blue-50">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-800">Biometric Login</h2>
                  <p className="mt-1 text-sm text-slate-600">Use fingerprint or face authentication on the login screen.</p>
                  {biometricMessage && <p role="status" className="mt-2 text-sm text-blue-800">{biometricMessage}</p>}
                </div>
                <SecondaryButton onClick={toggleBiometric} disabled={biometricBusy}>
                  {biometricBusy ? 'Please wait...' : biometricEnabled ? 'Disable' : 'Enable biometric login'}
                </SecondaryButton>
              </div>
            </div>
          )}

          <div className="card mobile-pad p-6">
            <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-100">
              <div className="w-10 h-10 bg-emerald-50 rounded-xl flex items-center justify-center">
                <UserCheck className="w-5 h-5 text-emerald-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Operator Session</h2>
                <p className="text-xs text-slate-400">Authenticated administrator profile</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider block mb-1">
                  Administrator Name
                </span>
                <span className="text-sm font-semibold text-slate-800">{admin?.name || 'Administrator'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider block mb-1">
                  Email Address
                </span>
                <span className="text-sm font-semibold text-slate-800 font-mono">{admin?.email || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider block mb-1">
                  Role & Privileges
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800 capitalize">
                  {admin?.role || 'Admin'}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider block mb-1">
                  Session Token
                </span>
                <span className="text-xs text-slate-600 font-mono">Bearer JWT (Active)</span>
              </div>
            </div>
          </div>

          <div className="card mobile-pad p-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="w-10 h-10 shrink-0 rounded-xl bg-blue-50 flex items-center justify-center"><UsersRound className="w-5 h-5 text-blue-600" /></div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-800">Admin Management</h2>
                  <p className="text-xs text-slate-400 mt-1">Manage Admin accounts, User IDs and login access.</p>
                </div>
              </div>
              <SecondaryButton onClick={() => navigate('/settings/admins')}>Open</SecondaryButton>
            </div>
          </div>

          <div className="card mobile-pad p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Employee Management</h2>
                <p className="text-xs text-slate-400 mt-1">Create, deactivate and reset employee accounts.</p>
              </div>
              <SecondaryButton onClick={() => navigate('/settings/employees')}>Open</SecondaryButton>
            </div>
          </div>

          {/* Organization Profile */}
          <div className="card mobile-pad p-6">
            <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-100">
              <div className="w-10 h-10 bg-navy-50 rounded-xl flex items-center justify-center">
                <Truck className="w-5 h-5 text-navy-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Organization Profile</h2>
                <p className="text-xs text-slate-400">Veer Hanuman Express Transport System</p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="settings-row flex items-center justify-between py-2 border-b border-slate-50 text-sm">
                <span className="text-slate-500">Operating Entity</span>
                <span className="font-semibold text-slate-800">Veer Hanuman Express (VHE)</span>
              </div>
              <div className="settings-row flex items-center justify-between py-2 border-b border-slate-50 text-sm">
                <span className="text-slate-500">System Function</span>
                <span className="font-medium text-slate-700">Transport Broker & Fleet Management</span>
              </div>
              <div className="settings-row flex items-center justify-between py-2 text-sm">
                <span className="text-slate-500">Deployment Target</span>
                <span className="font-medium text-slate-700">{isAndroid ? 'Android Application' : 'Windows Desktop Application'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Cloud Architecture & Build */}
        <div className="space-y-6">
          {/* Cloud Storage & Connection */}
          <div className="card p-5">
            <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 bg-blue-50 rounded-xl flex items-center justify-center">
                <Cloud className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Connection & Database</h2>
                <p className="text-xs text-slate-400">Live operational environment</p>
              </div>
            </div>

            <div aria-live="polite" className="space-y-3">
              {[
                ['Connection Mode', 'Online-Only (Real-time Cloud)'],
                ['Database', 'MongoDB Atlas (Cluster)'],
                ['Backend Engine', 'Express REST API'],
                ['Backend Status', health.backend],
                ['Database Status', health.database],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-2 text-xs">
                  <span className="text-slate-500">{label}</span>
                  <span className="font-medium text-slate-800 text-right">{value}</span>
                </div>
              ))}
            </div>
            {isAndroid && (
              <SecondaryButton className="mt-4 min-h-12" onClick={refreshHealth} disabled={!online || health.backend === 'Checking…'}>
                Check Connection
              </SecondaryButton>
            )}
            {isAndroid && (
              <SecondaryButton className="mt-2 min-h-12" onClick={() => window.dispatchEvent(new Event('tbms:check-update'))}>
                <RefreshCw className="w-4 h-4" /> Check for Updates
              </SecondaryButton>
            )}
          </div>

          {/* Security & Access */}
          <div className="card p-5">
            <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 bg-purple-50 rounded-xl flex items-center justify-center">
                <Shield className="w-5 h-5 text-purple-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Security & Integrity</h2>
                <p className="text-xs text-slate-400">Credential and route safeguards</p>
              </div>
            </div>

            <div className="space-y-3">
              {[
                ['API Protection', 'JWT Bearer Authentication'],
                ['Rate Limiting', 'Enabled (DDoS & Brute Force)'],
                ['Data Integrity', 'Atomic Fleet Booking'],
                ['Broker Archival', 'Soft-Delete Audit History'],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-2 text-xs">
                  <span className="text-slate-500">{label}</span>
                  <span className="font-medium text-emerald-700 text-right">{value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* System Version Card */}
          <div className="card p-5 bg-navy-950 text-white">
            <p className="font-bold text-sm tracking-wide">{appInfo.name || 'Veer Hanuman Express'}</p>
            <p className="text-navy-300 text-xs mt-0.5">Transport Broker Management System</p>
            <div className="mt-4 pt-3 border-t border-white/10 space-y-1.5 text-xs">
              <div className="flex justify-between text-navy-300">
                <span>Application Version</span>
                <span className="text-white font-mono font-medium">v{appInfo.version || appVersion}</span>
              </div>
              {isAndroid && appInfo.build && (
                <div className="flex justify-between text-navy-300">
                  <span>Android Build</span>
                  <span className="text-white font-mono font-medium">{appInfo.build}</span>
                </div>
              )}
              {!isAndroid && (
                <div className="flex justify-between text-navy-300">
                  <span>Release Status</span>
                  <span className="text-emerald-400 font-medium">Production Ready</span>
                </div>
              )}
            </div>
          </div>
          {isAndroid && (
            <div className="card p-5">
              <h2 className="text-sm font-semibold text-slate-800">Database Backup & Restore</h2>
              <p className="mt-1 text-sm text-slate-600">Use the administrator’s server tools to back up or restore the database.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
