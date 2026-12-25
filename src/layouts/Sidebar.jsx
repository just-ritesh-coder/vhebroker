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
  { to: '/parties',      icon: Building2,       label: 'Party Management' },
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

function SectionSwitch() {
  const quoteMode = useLocation().pathname.startsWith('/vhe-q');
  return (
    <div aria-label="Switch section" className="grid grid-cols-2 gap-1 rounded-lg p-1 bg-white/10 mx-3 mt-4">
      {[
        { to: '/', label: 'BMS', active: !quoteMode },
        { to: '/vhe-q', label: 'VHE-Q', active: quoteMode },
      ].map(({ to, label, active }) => (
        <Link key={to} to={to} aria-current={active ? 'page' : undefined}
          className={`rounded-md px-2 py-2 text-center text-xs font-semibold ${active
            ? 'bg-white text-navy-900'
            : 'text-navy-300 hover:text-white'}`}>{label}</Link>
      ))}
    </div>
  );
}

export default function Sidebar({ open, onNavigate }) {
  const { admin, user, accountType, logout, hasSectionAccess } = useAuth();
  const quoteMode = useLocation().pathname.startsWith('/vhe-q');
  const items = quoteMode
    ? (accountType === 'employee' ? QUOTE_NAV.filter((item) => !['/vhe-q/settings', '/vhe-q/customers'].includes(item.to)) : QUOTE_NAV)
    : NAV_ITEMS;
  const visibleQuoteItems = QUOTE_NAV.filter((item) => accountType === 'admin' || (item.to === '/vhe-q' && hasSectionAccess('quotations')));
  return (
    <>
    {open && <button type="button" className="mobile-sidebar-backdrop fixed inset-0 z-30 bg-black/40 desktop:hidden" aria-label="Close navigation" onClick={onNavigate} />}
    <aside
      id="app-sidebar"
      aria-hidden={!open}
      inert={!open ? true : undefined}
      data-mobile-drawer-open={open ? 'true' : 'false'}
      className={`mobile-sidebar fixed inset-y-0 left-0 z-40 flex w-[min(230px,85vw)] flex-shrink-0 flex-col select-none overflow-hidden bg-navy-950 transition-[transform,width] duration-200 desktop:relative desktop:inset-y-auto desktop:left-auto desktop:h-full desktop:z-auto desktop:translate-x-0 ${open ? 'translate-x-0 pointer-events-auto desktop:w-[230px]' : '-translate-x-full pointer-events-none desktop:pointer-events-auto desktop:w-0'}`}
    >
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

      <div onClick={onNavigate}><SectionSwitch /></div>

      {/* Main navigation */}
      <nav aria-label={quoteMode ? 'VHE-Q navigation' : 'Main navigation'} className="min-h-0 flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <p className="text-navy-400 text-[10px] font-semibold uppercase tracking-widest px-2 mb-2">{quoteMode ? 'VHE-Q' : 'Main Menu'}</p>
        {(quoteMode ? visibleQuoteItems : items).map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            end={to === '/' || to === '/vhe-q'}
            className={({ isActive }) =>
              `flex w-full min-w-0 items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group ${
                isActive
                  ? 'bg-navy-600 text-white shadow-sm'
                  : 'text-navy-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-white' : 'text-navy-400 group-hover:text-white'}`} />
                <span className="min-w-0 flex-1 truncate">{label}</span>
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
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex w-full min-w-0 items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group ${
                isActive
                  ? 'bg-navy-600 text-white'
                  : 'text-navy-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-white' : 'text-navy-400 group-hover:text-white'}`} />
                <span className="min-w-0 flex-1 truncate">{label}</span>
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
            onClick={() => { onNavigate?.(); logout(); }}
            title="Sign out"
            aria-label="Sign out"
            className="text-navy-400 hover:text-red-400 p-1 rounded transition-colors flex-shrink-0 ml-1"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
    </>
  );
}
