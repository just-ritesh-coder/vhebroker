import React from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './layouts/AppLayout';
import Dashboard from './pages/Dashboard';
import BrokerManagement from './pages/BrokerManagement';
import VehicleAvailability from './pages/VehicleAvailability';
import RouteSearch from './pages/RouteSearch';
import Settings from './pages/Settings';

/**
 * Veer Hanuman Express - Transport Broker Management System (Phase 2.6)
 * Uses HashRouter for safe desktop Electron offline compatibility
 */
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index path="/"             element={<Dashboard />} />
          <Route path="/brokers"            element={<BrokerManagement />} />
          <Route path="/vehicles"           element={<VehicleAvailability />} />
          <Route path="/route-search"       element={<RouteSearch />} />
          <Route path="/settings"           element={<Settings />} />
        </Route>
        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
