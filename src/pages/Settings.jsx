import React from 'react';
import { Database, Shield, Truck, UserCheck, Cloud } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { useAuth } from '../context/AuthContext';
import { request } from '../services/api';

export default function Settings() {
  const { admin } = useAuth();
  const [version, setVersion] = React.useState('1.0.0');
  const [databaseStatus, setDatabaseStatus] = React.useState('checking');

  React.useEffect(() => {
    if (window.appInfo?.getVersion) {
      window.appInfo.getVersion().then((v) => {
        if (v) setVersion(v);
      }).catch(() => {});
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    request('/health')
      .then((response) => {
        const database = response?.data?.database;
        const status = typeof database === 'string' ? database : database?.status;
        if (!cancelled) setDatabaseStatus(status || 'unknown');
      })
      .catch(() => {
        if (!cancelled) setDatabaseStatus('unreachable');
      });
    return () => { cancelled = true; };
  }, []);

  const databaseStatusLabel = {
    connected: 'Connected',
    disconnected: 'Disconnected',
    unconfigured: 'Not configured',
    connecting: 'Connecting',
    unreachable: 'Backend unreachable',
    checking: 'Checking…',
  }[databaseStatus] || 'Status unknown';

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
          <div className="card p-6">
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

          {/* Organization Profile */}
          <div className="card p-6">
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
              <div className="flex items-center justify-between py-2 border-b border-slate-50 text-sm">
                <span className="text-slate-500">Operating Entity</span>
                <span className="font-semibold text-slate-800">Veer Hanuman Express (VHE)</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-50 text-sm">
                <span className="text-slate-500">System Function</span>
                <span className="font-medium text-slate-700">Transport Broker & Fleet Management</span>
              </div>
              <div className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-500">Deployment Target</span>
                <span className="font-medium text-slate-700">Windows Desktop Application</span>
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

            <div className="space-y-3">
              {[
                ['Connection Mode', 'Online-Only (Real-time Cloud)'],
                ['Database', 'MongoDB Atlas (Cluster)'],
                ['Backend Engine', 'Express REST API'],
                ['Database Status', databaseStatusLabel],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-2 text-xs">
                  <span className="text-slate-500">{label}</span>
                  <span className="font-medium text-slate-800 text-right">{value}</span>
                </div>
              ))}
            </div>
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
            <p className="font-bold text-sm tracking-wide">Veer Hanuman Express</p>
            <p className="text-navy-300 text-xs mt-0.5">Transport Broker Management System</p>
            <div className="mt-4 pt-3 border-t border-white/10 space-y-1.5 text-xs">
              <div className="flex justify-between text-navy-300">
                <span>Application Version</span>
                <span className="text-white font-mono font-medium">v{version}</span>
              </div>
              <div className="flex justify-between text-navy-300">
                <span>Release Status</span>
                <span className="text-emerald-400 font-medium">Production Ready</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
