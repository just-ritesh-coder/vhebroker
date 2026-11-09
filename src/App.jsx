import React from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppLayout from './layouts/AppLayout';
import Dashboard from './pages/Dashboard';
import BrokerManagement from './pages/BrokerManagement';
import VehicleAvailability from './pages/VehicleAvailability';
import RouteSearch from './pages/RouteSearch';
import Settings from './pages/Settings';
import Login from './pages/Login';
import { Loader2 } from 'lucide-react';

/**
 * Veer Hanuman Express - Transport Broker Management System (Phase 5)
 * Protected routes with AuthProvider and HashRouter
 */
function AuthenticatedApp() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-navy-950 flex flex-col items-center justify-center text-white">
        <Loader2 className="w-10 h-10 animate-spin text-orange-500 mb-4" />
        <p className="text-sm font-medium text-slate-300">Loading VHE TBMS...</p>
      </div>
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
        <Route path="/vehicles" element={<VehicleAvailability />} />
        <Route path="/route-search" element={<RouteSearch />} />
        <Route path="/settings" element={<Settings />} />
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
