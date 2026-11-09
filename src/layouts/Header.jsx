import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bell, Search, ChevronRight, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const PAGE_META = {
  '/':             { title: 'Dashboard',            crumbs: ['Dashboard'] },
  '/brokers':      { title: 'Broker Management',    crumbs: ['Dashboard', 'Brokers'] },
  '/vehicles':     { title: 'Vehicle Availability', crumbs: ['Dashboard', 'Vehicles'] },
  '/route-search': { title: 'Route Search',         crumbs: ['Dashboard', 'Route Search'] },
  '/settings':     { title: 'Settings',             crumbs: ['Dashboard', 'Settings'] },
};

function formatDate() {
  return new Date().toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

export default function Header() {
  const { pathname } = useLocation();
  const { admin, logout } = useAuth();
  const meta = PAGE_META[pathname] || { title: 'Veer Hanuman Express', crumbs: ['Dashboard'] };
  const [notifOpen, setNotifOpen] = useState(false);
  const initial = (admin?.name || 'Admin').charAt(0).toUpperCase();

  return (
    <header className="h-14 flex-shrink-0 bg-white border-b border-slate-200 flex items-center px-6 gap-4">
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
        <div className="relative hidden md:block">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Quick search..."
            className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-500 focus:border-transparent w-48 transition-all"
          />
        </div>

        {/* Notifications */}
        <div className="relative">
          <button
            id="notif-btn"
            onClick={() => setNotifOpen((v) => !v)}
            className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
          >
            <Bell className="w-4 h-4" />
            <span className="absolute top-1 right-1 w-2 h-2 bg-emerald-500 rounded-full" />
          </button>
          {notifOpen && (
            <div className="absolute right-0 top-10 w-72 bg-white border border-slate-200 rounded-xl shadow-xl z-50">
              <div className="px-4 py-3 border-b border-slate-100">
                <p className="text-sm font-semibold text-slate-800">Notifications</p>
              </div>
              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {[
                  { msg: 'New vehicle listed: Delhi → Mumbai (25T)', time: '15m ago', color: 'bg-blue-500' },
                  { msg: 'Shree Ram Roadways updated contact mobile', time: '1h ago', color: 'bg-emerald-500' },
                  { msg: 'Bharat Logistics verified vehicle availability', time: '2h ago', color: 'bg-amber-500' },
                ].map((n, i) => (
                  <div key={i} className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50 cursor-pointer">
                    <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${n.color}`} />
                    <div>
                      <p className="text-xs text-slate-700">{n.msg}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">{n.time}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="px-4 py-2.5 border-t border-slate-100">
                <button
                  onClick={() => setNotifOpen(false)}
                  className="text-xs text-navy-600 font-medium hover:underline"
                >
                  Mark all as read
                </button>
              </div>
            </div>
          )}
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
  );
}
