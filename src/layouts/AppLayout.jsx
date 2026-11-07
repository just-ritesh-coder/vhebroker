import React from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import { ToastContainer } from '../components/Toast';
import useToast from '../hooks/useToast';

// Expose toast globally via context so any page can call it
export const ToastContext = React.createContext(null);

export default function AppLayout() {
  const { toasts, showToast, removeToast } = useToast();

  return (
    <ToastContext.Provider value={showToast}>
      <div className="flex h-screen bg-slate-50 overflow-hidden">
        <Sidebar />
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          <Header />
          <main className="flex-1 overflow-y-auto p-6">
            <Outlet />
          </main>
        </div>
        <ToastContainer toasts={toasts} onClose={removeToast} />
      </div>
    </ToastContext.Provider>
  );
}
