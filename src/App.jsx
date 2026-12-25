import React, { lazy, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppLayout from './layouts/AppLayout';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import { Loader2 } from 'lucide-react';
import { minimizeAndroidApp, watchAndroidApp } from './services/platform.mjs';

function AccessPending() {
  return <main className="flex min-h-full items-center justify-center p-6"><section className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm"><h1 className="text-xl font-semibold text-slate-900">Access pending</h1><p className="mt-2 text-sm text-slate-600">Your Admin has not assigned any application sections yet. Please contact an Admin for access.</p></section></main>;
}

function SectionRoute({ permission, children }) {
  const { accountType, loading, hasSectionAccess } = useAuth();
  if (loading) return <p role="status" className="p-6 text-sm text-slate-600">Checking access…</p>;
  if (accountType === 'admin' || hasSectionAccess(permission)) return children;
  return <Navigate to="/access-pending" replace />;
}

const BrokerManagement = lazy(() => import('./pages/BrokerManagement'));
const RouteSearch = lazy(() => import('./pages/RouteSearch'));
const Settings = lazy(() => import('./pages/Settings'));
const QuoteDashboard = lazy(() => import('./quote/pages/Dashboard'));
const QuoteCustomers = lazy(() => import('./quote/pages/Customers'));
const QuoteSettings = lazy(() => import('./quote/pages/Settings'));
const CreateQuotation = lazy(() => import('./quote/pages/CreateQuotation'));
const PartyManagement = lazy(() => import('./pages/PartyManagement'));
const EmployeeManagement = lazy(() => import('./pages/EmployeeManagement'));
const AdminManagement = lazy(() => import('./pages/AdminManagement'));
const LoadManagement = lazy(() => import('./pages/LoadManagementWorkflow'));

function AuthenticatedApp() {
  const { isAuthenticated, accountType, loading, restoreError, retryRestore, logout } = useAuth();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  useEffect(() => watchAndroidApp('backButton', ({ canGoBack }) => {
    const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
    const dialog = dialogs[dialogs.length - 1];
    if (dialog) {
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } else if (document.querySelector('[data-mobile-drawer-open="true"]')) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    } else if (isAuthenticated && (pathname !== '/' || search)) {
      if (canGoBack && window.history.state?.idx > 0) navigate(-1);
      else navigate(pathname.startsWith('/vhe-q/') ? '/vhe-q' : '/', { replace: true });
    } else {
      void minimizeAndroidApp().catch(() => {});
    }
  }), [isAuthenticated, navigate, pathname, search]);

  if (loading) {
    return (
      <div className="min-h-screen bg-navy-950 flex flex-col items-center justify-center text-white">
        <Loader2 className="w-10 h-10 animate-spin text-orange-500 mb-4" />
        <p className="text-sm font-medium text-slate-300">Loading VHE TBMS...</p>
      </div>
    );
  }

  if (restoreError) {
    return (
      <main className="h-full overflow-auto bg-navy-950 text-white flex flex-col justify-center items-center gap-3 px-5 py-6 text-center">
        <h1 className="text-lg font-semibold">Couldn’t restore your session</h1>
        <p role="alert" className="max-w-sm text-sm text-slate-200">{restoreError}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <PrimaryButton onClick={retryRestore} className="min-h-12">Try Again</PrimaryButton>
          <SecondaryButton onClick={logout} className="min-h-12">Sign Out</SecondaryButton>
        </div>
      </main>
    );
  }

  if (!isAuthenticated) {
    return <Login />;
  }

  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index path="/" element={<SectionRoute permission="dashboard"><Dashboard /></SectionRoute>} />
        <Route path="/brokers" element={<SectionRoute permission="broker_management"><BrokerManagement /></SectionRoute>} />
        <Route path="/vehicles" element={<Navigate to="/route-search" replace />} />
        <Route path="/route-search" element={<SectionRoute permission="route_enquiry"><RouteSearch /></SectionRoute>} />
        <Route path="/parties" element={<SectionRoute permission="party_management"><PartyManagement /></SectionRoute>} />
        <Route path="/loads" element={<SectionRoute permission="lr_management"><LoadManagement /></SectionRoute>} />
        {accountType === 'admin' && <Route path="/settings" element={<Settings />} />}
        {accountType === 'admin' && <Route path="/settings/employees" element={<EmployeeManagement />} />}
        {accountType === 'admin' && <Route path="/settings/admins" element={<AdminManagement />} />}
        <Route path="/vhe-q" element={<SectionRoute permission="quotations"><QuoteDashboard /></SectionRoute>} />
        {accountType === 'admin' && <Route path="/vhe-q/customers" element={<QuoteCustomers />} />}
        {accountType === 'admin' && <Route path="/vhe-q/settings" element={<QuoteSettings />} />}
        <Route path="/vhe-q/create-quotation" element={<SectionRoute permission="quotations"><CreateQuotation /></SectionRoute>} />
        <Route path="/access-pending" element={<AccessPending />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <AuthenticatedApp />
      </AuthProvider>
    </HashRouter>
  );
}
