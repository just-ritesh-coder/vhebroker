import React, { lazy, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppLayout from './layouts/AppLayout';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import { Loader2 } from 'lucide-react';
import { minimizeAndroidApp, watchAndroidApp } from './services/platform.mjs';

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
        <Route index path="/" element={<Dashboard />} />
        <Route path="/brokers" element={<BrokerManagement />} />
        <Route path="/vehicles" element={<Navigate to="/route-search" replace />} />
        <Route path="/route-search" element={<RouteSearch />} />
        <Route path="/parties" element={<PartyManagement />} />
        <Route path="/loads" element={<LoadManagement />} />
        {accountType === 'admin' && <Route path="/settings" element={<Settings />} />}
        {accountType === 'admin' && <Route path="/settings/employees" element={<EmployeeManagement />} />}
        {accountType === 'admin' && <Route path="/settings/admins" element={<AdminManagement />} />}
        <Route path="/vhe-q" element={<QuoteDashboard />} />
        {accountType === 'admin' && <Route path="/vhe-q/customers" element={<QuoteCustomers />} />}
        {accountType === 'admin' && <Route path="/vhe-q/settings" element={<QuoteSettings />} />}
        <Route path="/vhe-q/create-quotation" element={<CreateQuotation />} />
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
