import React from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  MapPin,
  Settings,
  LogOut,
  FileText,
  Building2,
  ClipboardList,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/',             icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/brokers',      icon: Users,           label: 'Broker Management', mobileLabel: 'Brokers' },
  { to: '/route-search', icon: MapPin,          label: 'Route Enquiry' },
  { to: '/parties',      icon: Building2,       label: 'Parties' },
  { to: '/loads',        icon: ClipboardList,   label: 'LR / Load Management', mobileLabel: 'Loads' },
];

const BOTTOM_NAV = [
  { to: '/settings', icon: Settings, label: 'Settings' },
];

const QUOTE_NAV = [
  { to: '/vhe-q', icon: FileText, label: 'Quotations' },
  { to: '/vhe-q/customers', icon: Users, label: 'Customers' },
  { to: '/vhe-q/settings', icon: Settings, label: 'Settings' },
];

function SectionSwitch({ mobile = false }) {
  const quoteMode = useLocation().pathname.startsWith('/vhe-q');
  return (
    <div aria-label="Switch section" className={`grid grid-cols-2 gap-1 rounded-lg p-1 ${mobile ? 'bg-slate-100 mx-3 my-1' : 'bg-white/10 mx-3 mt-4'}`}>
      {[
        { to: '/', label: 'BMS', active: !quoteMode },
        { to: '/vhe-q', label: 'VHE-Q', active: quoteMode },
      ].map(({ to, label, active }) => (
        <Link key={to} to={to} aria-current={active ? 'page' : undefined}
          className={`rounded-md px-2 py-2 text-center text-xs font-semibold ${active
            ? mobile ? 'bg-white text-navy-800 shadow-sm' : 'bg-white text-navy-900'
            : mobile ? 'text-slate-600' : 'text-navy-300 hover:text-white'}`}>{label}</Link>
      ))}
    </div>
  );
}

export default function Sidebar() {
  const { admin, user, accountType, logout } = useAuth();
  const quoteMode = useLocation().pathname.startsWith('/vhe-q');
  const items = quoteMode
    ? (accountType === 'employee' ? QUOTE_NAV.filter((item) => !['/vhe-q/settings', '/vhe-q/customers'].includes(item.to)) : QUOTE_NAV)
    : NAV_ITEMS;
  return (
    <aside className="w-[230px] flex-shrink-0 bg-navy-950 hidden desktop:flex flex-col h-full select-none">
      {/* Logo & Brand */}
      <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10">
        <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center flex-shrink-0 shadow-inner overflow-hidden">
          <img src="./icon.png" alt="Veer Hanuman Express" className="w-full h-full object-cover object-[50%_38%]" />
        </div>
        <div className="min-w-0">
          <p className="text-white font-bold text-sm tracking-wide leading-tight truncate">Veer Hanuman Express</p>
          <p className="text-navy-300 text-[10px] mt-0.5 leading-none">Broker Management</p>
        </div>
      </div>

      <SectionSwitch />

      {/* Main navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <p className="text-navy-400 text-[10px] font-semibold uppercase tracking-widest px-2 mb-2">{quoteMode ? 'VHE-Q' : 'Main Menu'}</p>
        {items.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/' || to === '/vhe-q'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group ${
                isActive
                  ? 'bg-navy-600 text-white shadow-sm'
                  : 'text-navy-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-white' : 'text-navy-400 group-hover:text-white'}`} />
                <span className="truncate">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom navigation */}
      <div className="px-3 pb-4 border-t border-white/10 pt-3 space-y-1">
        {!quoteMode && accountType === 'admin' && BOTTOM_NAV.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group ${
                isActive
                  ? 'bg-navy-600 text-white'
                  : 'text-navy-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-white' : 'text-navy-400 group-hover:text-white'}`} />
                <span className="truncate">{label}</span>
              </>
            )}
          </NavLink>
        ))}

        {/* Admin identifier */}
        <div className="flex items-center justify-between px-3 py-2.5 mt-2 rounded-lg bg-white/5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-navy-600 flex items-center justify-center flex-shrink-0">
              <span className="text-white text-xs font-bold">{(user?.name || admin?.name || 'A').charAt(0).toUpperCase()}</span>
            </div>
            <div className="min-w-0">
              <p className="text-white text-xs font-semibold truncate">{user?.name || admin?.name || 'VHE Admin'}</p>
              <p className="text-navy-400 text-[10px] truncate">{user?.email || admin?.email || (accountType === 'employee' ? 'Employee' : 'Control Panel')}</p>
            </div>
          </div>
          <button
            onClick={logout}
            title="Sign out"
            className="text-navy-400 hover:text-red-400 p-1 rounded transition-colors flex-shrink-0 ml-1"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

export function MobileNavigation() {
  const { accountType } = useAuth();
  const quoteMode = useLocation().pathname.startsWith('/vhe-q');
  const mobileItems = quoteMode
    ? (accountType === 'employee' ? QUOTE_NAV.filter((item) => !['/vhe-q/settings', '/vhe-q/customers'].includes(item.to)) : QUOTE_NAV)
    : (accountType === 'employee' ? NAV_ITEMS : [...NAV_ITEMS, ...BOTTOM_NAV]);
  return (
    <div className="mobile-nav desktop:hidden shrink-0 border-t border-slate-200 bg-white">
      <SectionSwitch mobile />
      <nav aria-label="Main navigation" className={`grid ${quoteMode ? (accountType === 'employee' ? 'grid-cols-1' : 'grid-cols-3') : (accountType === 'employee' ? 'grid-cols-4' : 'grid-cols-4')}`}>
      {mobileItems.map(({ to, icon: Icon, label, mobileLabel }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/' || to === '/vhe-q'}
          className={({ isActive }) =>
            `flex flex-col items-center justify-center rounded-xl font-semibold text-center ${isActive ? 'bg-navy-50 text-navy-800' : 'text-slate-600'}`
          }
        >
          <Icon className="w-[19px] h-[19px] shrink-0" aria-hidden="true" />
          <span>{mobileLabel || label}</span>
        </NavLink>
      ))}
      </nav>
    </div>
  );
}
