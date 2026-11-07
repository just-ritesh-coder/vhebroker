import React, { useState, useContext } from 'react';
import { Database, Bell, Shield, Info, Truck } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { PrimaryButton } from '../components/Buttons';
import { ToastContext } from '../layouts/AppLayout';

export default function Settings() {
  const showToast = useContext(ToastContext);
  const [notifications, setNotifications] = useState(true);
  const [autoBackup, setAutoBackup]       = useState(true);
  const [company, setCompany]             = useState('Veer Hanuman Express');
  const [phone, setPhone]                 = useState('9876543210');
  const [address, setAddress]             = useState('Transport Nagar, New Delhi - 110006');

  function handleSave() {
    showToast('Settings saved successfully!', 'success');
  }

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="System preferences and organization profile"
        actions={<PrimaryButton onClick={handleSave}>Save Settings</PrimaryButton>}
      />

      <div className="grid grid-cols-3 gap-6">
        {/* Company & Preferences Panel */}
        <div className="col-span-2 space-y-5">
          <div className="card p-6">
            <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-100">
              <div className="w-9 h-9 bg-navy-50 rounded-xl flex items-center justify-center">
                <Truck className="w-5 h-5 text-navy-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Organization Profile</h2>
                <p className="text-xs text-slate-400">Veer Hanuman Express Transport System</p>
              </div>
            </div>
            <div className="space-y-4">
              <div>
                <label className="form-label" htmlFor="company_name_setting">Agency / Company Name</label>
                <input
                  id="company_name_setting"
                  className="form-input"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="form-label" htmlFor="contact_phone">Contact Phone</label>
                  <input
                    id="contact_phone"
                    className="form-input"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                  />
                </div>
                <div>
                  <label className="form-label" htmlFor="office_address">Office Address</label>
                  <input
                    id="office_address"
                    className="form-input"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="City / Hub address"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Preferences */}
          <div className="card p-6">
            <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-100">
              <div className="w-9 h-9 bg-blue-50 rounded-xl flex items-center justify-center">
                <Bell className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Operational Preferences</h2>
                <p className="text-xs text-slate-400">Desktop notifications & data safeguards</p>
              </div>
            </div>
            <div className="space-y-4">
              <Toggle
                label="Enable Desktop Alerts"
                description="Show alerts for vehicle availability updates and partner changes"
                checked={notifications}
                onChange={setNotifications}
              />
              <Toggle
                label="Auto Backup System State"
                description="Keep local state copies synchronized on application exit"
                checked={autoBackup}
                onChange={setAutoBackup}
              />
            </div>
          </div>
        </div>

        {/* System Diagnostics */}
        <div className="space-y-5">
          {/* System Specs */}
          <div className="card p-5">
            <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 bg-emerald-50 rounded-xl flex items-center justify-center">
                <Database className="w-5 h-5 text-emerald-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Storage Architecture</h2>
                <p className="text-xs text-slate-400">Standalone Desktop Mode</p>
              </div>
            </div>
            <div className="space-y-2.5">
              {[
                ['Storage Mode', 'Desktop Local State (Phase 2.6)'],
                ['Status', 'Active & Synchronized ✓'],
                ['Network Dependency', 'Zero (Fully Offline Enabled)'],
                ['WhatsApp Integration', 'Click-to-Chat (Admin Verified)'],
              ].map(([l, v]) => (
                <div key={l} className="flex items-start justify-between gap-2">
                  <span className="text-xs text-slate-400">{l}</span>
                  <span className="text-xs text-slate-700 font-medium text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Security */}
          <div className="card p-5">
            <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 bg-purple-50 rounded-xl flex items-center justify-center">
                <Shield className="w-5 h-5 text-purple-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Access Governance</h2>
                <p className="text-xs text-slate-400">Security & credentials isolation</p>
              </div>
            </div>
            <div className="space-y-2.5">
              {[
                ['Broker Software Login', 'Disabled / Not Required ✓'],
                ['Admin Privileges', 'Single Desktop Console ✓'],
                ['Context Isolation', 'Enabled ✓'],
                ['Secure Navigation', 'Hash-based offline router ✓'],
              ].map(([l, v]) => (
                <div key={l} className="flex items-start justify-between gap-2">
                  <span className="text-xs text-slate-400">{l}</span>
                  <span className={`text-xs font-medium text-right ${v.includes('✓') ? 'text-emerald-600' : 'text-slate-700'}`}>{v}</span>
                </div>
              ))}
            </div>
          </div>

          {/* About Card */}
          <div className="card p-5 bg-navy-950">
            <p className="text-white font-bold text-sm tracking-wide">Veer Hanuman Express</p>
            <p className="text-navy-300 text-xs mt-0.5">Transport Broker Management System</p>
            <p className="text-navy-400 text-xs mt-3">Release: Phase 2.6 Client Milestone</p>
            <p className="text-navy-400 text-xs">Platform: Windows x64 Desktop Application</p>
            <p className="text-emerald-400 text-xs font-semibold mt-2">Verified Demo Edition</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Toggle({ label, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-slate-700">{label}</p>
        <p className="text-xs text-slate-400 mt-0.5">{description}</p>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative flex-shrink-0 w-10 rounded-full transition-colors duration-200 ${checked ? 'bg-navy-600' : 'bg-slate-300'}`}
        style={{ height: '22px', width: '40px' }}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${checked ? 'translate-x-[18px]' : 'translate-x-0'}`}
        />
      </button>
    </div>
  );
}
