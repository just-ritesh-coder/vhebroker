import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import { ToastContainer } from '../components/Toast';
import useToast from '../hooks/useToast';
import useOnline from '../hooks/useOnline';
import { isAndroid } from '../services/platform.mjs';
import { EMPTY_ENQUIRY_DRAFT } from '../utils/routeEnquiry.mjs';
import AndroidUpdateManager from '../components/AndroidUpdateManager';
import { useAuth } from '../context/AuthContext';
import { session } from '../services/session.mjs';
import '../quote/quote.css';

// Expose toast globally via context so any page can call it
export const ToastContext = React.createContext(null);

function BiometricSetupPrompt() {
  const { isAuthenticated, accountType } = useAuth();
  const showToast = React.useContext(ToastContext);
  const [available, setAvailable] = React.useState(false);
  const [enabled, setEnabled] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!isAndroid || !isAuthenticated) return undefined;
    let active = true;
    Promise.all([session.biometricStatus(), session.biometricEnabled()]).then(([status, setting]) => {
      if (active) { setAvailable(Boolean(status?.available)); setEnabled(Boolean(setting)); }
    }).catch(() => {});
    return () => { active = false; };
  }, [isAuthenticated]);

  if (!isAndroid || !isAuthenticated || accountType !== 'employee' || !available) return null;
  async function toggle() {
    setBusy(true);
    try {
      if (enabled) { await session.disableBiometric(); setEnabled(false); showToast('Biometric login disabled', 'success'); }
      else { await session.enableBiometric(); setEnabled(true); showToast('Biometric login enabled', 'success'); }
    } catch (error) {
      showToast(error?.message || 'Biometric authentication was not completed', 'error');
    } finally { setBusy(false); }
  }
  return <div className="shrink-0 border-b border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-900 flex flex-wrap items-center justify-between gap-2"><span>{enabled ? 'Biometric login is enabled on this device.' : 'Use fingerprint or face authentication for faster secure login.'}</span><button type="button" className="rounded-lg border border-blue-300 bg-white px-3 py-1.5 font-semibold hover:bg-blue-100 disabled:opacity-50" onClick={toggle} disabled={busy}>{busy ? 'Please wait…' : enabled ? 'Disable' : 'Enable biometric login'}</button></div>;
}

export default function AppLayout() {
  const { toasts, showToast, removeToast } = useToast();
  const { pathname } = useLocation();
  const quoteMode = pathname.startsWith('/vhe-q');
  const [sidebarOpen, setSidebarOpen] = useState(() => window.matchMedia('(min-width: 1100px)').matches);
  const mainRef = useRef(null);
  const online = useOnline();
  const enquiryDraft = useRef(EMPTY_ENQUIRY_DRAFT);

  useEffect(() => {
    mainRef.current.scrollTop = 0;
    if (!window.matchMedia('(min-width: 1100px)').matches) setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1100px)');
    const syncSidebar = (event) => setSidebarOpen(event.matches);
    desktop.addEventListener('change', syncSidebar);
    return () => desktop.removeEventListener('change', syncSidebar);
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && !window.matchMedia('(min-width: 1100px)').matches) setSidebarOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [sidebarOpen]);

  return (
    <ToastContext.Provider value={showToast}>
      <div className={`app-shell flex h-full flex-col desktop:flex-row bg-slate-50 overflow-hidden ${sidebarOpen ? 'mobile-drawer-open' : ''}`}>
        <Sidebar open={sidebarOpen} onNavigate={() => {
          if (!window.matchMedia('(min-width: 1100px)').matches) setSidebarOpen(false);
        }} />
        <div className="flex w-full min-w-0 flex-col flex-1 overflow-hidden desktop:w-auto">
          <Header sidebarOpen={sidebarOpen} onToggleSidebar={() => setSidebarOpen((open) => !open)} />
          <BiometricSetupPrompt />
          {isAndroid && !online && (
            <p role="status" className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
              Offline. Reconnect to load or save changes.
            </p>
          )}
          <main ref={mainRef} className={`app-main w-full min-w-0 flex-1 min-h-0 overflow-y-auto desktop:w-auto ${quoteMode ? 'quote-app p-0' : 'p-4 desktop:p-6'}`}>
            <Suspense fallback={<p role="status" className="text-sm text-slate-600">Loading page…</p>}>
              <Outlet context={{ enquiryDraft, online }} />
            </Suspense>
          </main>
        </div>
        <ToastContainer toasts={toasts} onClose={removeToast} />
        <AndroidUpdateManager />
      </div>
    </ToastContext.Provider>
  );
}
