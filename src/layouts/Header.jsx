import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search, ChevronRight, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const PAGE_META = {
  '/':             { title: 'Dashboard',            crumbs: ['Dashboard'] },
  '/brokers':      { title: 'Broker Management',    crumbs: ['Dashboard', 'Brokers'] },
  '/route-search': { title: 'Route Enquiry',        crumbs: ['Dashboard', 'Route Enquiry'] },
  '/loads':        { title: 'LR / Load Management', crumbs: ['Dashboard', 'LR / Load Management'] },
  '/parties':      { title: 'Party Management',    crumbs: ['Dashboard', 'Party Management'] },
  '/settings':     { title: 'Settings',             crumbs: ['Dashboard', 'Settings'] },
  '/vhe-q':        { title: 'VHE-Q',                crumbs: ['VHE-Q', 'Quotations'] },
  '/vhe-q/customers': { title: 'Customers',        crumbs: ['VHE-Q', 'Customers'] },
  '/vhe-q/settings': { title: 'Quotation Settings', crumbs: ['VHE-Q', 'Settings'] },
  '/vhe-q/create-quotation': { title: 'Create Quotation', crumbs: ['VHE-Q', 'Create Quotation'] },
};

function formatDate() {
  return new Date().toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

export default function Header({ sidebarOpen, onToggleSidebar }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { admin, logout } = useAuth();
  const meta = PAGE_META[pathname] || { title: 'Veer Hanuman Express', crumbs: ['Dashboard'] };
  const [quickSearch, setQuickSearch] = useState('');
  const initial = (admin?.name || 'Admin').charAt(0).toUpperCase();

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter' && quickSearch.trim()) {
      navigate(`/brokers?q=${encodeURIComponent(quickSearch.trim())}`);
    }
  };

  return (
    <>
      <header className="mobile-header desktop:hidden flex items-center justify-between gap-2 px-4 bg-white border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button type="button" onClick={onToggleSidebar} aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={sidebarOpen} aria-controls="app-sidebar" className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100">
            {sidebarOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
          </button>
          <div className="grid place-items-center w-8 h-8 shrink-0 rounded-lg bg-navy-600 text-white">
            <img src="./icon.png" alt="" className="w-4 h-4 object-cover object-[50%_38%] rounded" aria-hidden="true" />
          </div>
          <span className="truncate font-bold text-sm text-navy-950">Veer Hanuman Express</span>
        </div>
        <button type="button" onClick={logout} aria-label="Sign out" className="grid place-items-center rounded-lg text-slate-600 hover:bg-slate-100">
          <LogOut className="w-4 h-4" aria-hidden="true" />
        </button>
      </header>
      <header className="h-14 flex-shrink-0 bg-white border-b border-slate-200 hidden desktop:flex items-center px-6 gap-4">
      <button type="button" onClick={onToggleSidebar} aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={sidebarOpen} aria-controls="app-sidebar" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100" title={sidebarOpen ? 'Close navigation' : 'Open navigation'}>
        {sidebarOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
      </button>
      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 text-sm flex-1 min-w-0">
        {meta.crumbs.map((crumb, i) => (
          <React.Fragment key={crumb}>
            {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-300 flex-shrink-0" />}
            <span
              className={i === meta.crumbs.length - 1
                ? 'font-semibold text-slate-800 truncate'
                : 'text-slate-400 truncate'}
            >
              {crumb}
            </span>
          </React.Fragment>
        ))}
      </div>

      {/* Right zone */}
      <div className="flex items-center gap-3 flex-shrink-0">
        {/* Date */}
        <span className="text-xs text-slate-400 hidden lg:block">{formatDate()}</span>

        {/* Quick search input */}
        <div className={`relative hidden md:block ${pathname.startsWith('/vhe-q') ? 'desktop:hidden' : ''}`}>
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Quick search (Enter)..."
            value={quickSearch}
            onChange={(e) => setQuickSearch(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-500 focus:border-transparent w-48 transition-all"
          />
        </div>

        {/* Admin avatar & logout */}
        <div className="flex items-center gap-3 pl-3 border-l border-slate-200">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-navy-600 flex items-center justify-center flex-shrink-0">
              <span className="text-white text-xs font-bold">{initial}</span>
            </div>
            <div className="hidden lg:block text-left">
              <p className="text-xs font-semibold text-slate-800 leading-tight">{admin?.name || 'Admin'}</p>
              <p className="text-[10px] text-slate-400 capitalize">{admin?.role || 'admin'}</p>
            </div>
          </div>
          <button
            onClick={logout}
            title="Logout"
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
      </header>
    </>
  );
}
