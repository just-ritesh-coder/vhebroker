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
import '../quote/quote.css';

// Expose toast globally via context so any page can call it
export const ToastContext = React.createContext(null);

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
