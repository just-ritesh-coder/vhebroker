import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Truck,
  MapPin,
  Settings,
  TruckIcon,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/',             icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/brokers',      icon: Users,           label: 'Broker Management' },
  { to: '/vehicles',     icon: Truck,           label: 'Vehicle Availability' },
  { to: '/route-search', icon: MapPin,          label: 'Route Search' },
];

const BOTTOM_NAV = [
  { to: '/settings', icon: Settings, label: 'Settings' },
];

export default function Sidebar() {
  const { admin, logout } = useAuth();
  return (
    <aside className="w-[230px] flex-shrink-0 bg-navy-950 flex flex-col h-full select-none">
      {/* Logo & Brand */}
      <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10">
        <div className="w-10 h-10 bg-navy-600 rounded-xl flex items-center justify-center flex-shrink-0 shadow-inner">
          <TruckIcon className="w-5 h-5 text-white" />
        </div>
        <div className="min-w-0">
          <p className="text-white font-bold text-sm tracking-wide leading-tight truncate">Veer Hanuman Express</p>
          <p className="text-navy-300 text-[10px] mt-0.5 leading-none">Broker Management</p>
        </div>
      </div>

      {/* Main navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <p className="text-navy-400 text-[10px] font-semibold uppercase tracking-widest px-2 mb-2">Main Menu</p>
        {NAV_ITEMS.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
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
        {BOTTOM_NAV.map(({ to, icon: Icon, label }) => (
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
              <span className="text-white text-xs font-bold">{(admin?.name || 'A').charAt(0).toUpperCase()}</span>
            </div>
            <div className="min-w-0">
              <p className="text-white text-xs font-semibold truncate">{admin?.name || 'VHE Admin'}</p>
              <p className="text-navy-400 text-[10px] truncate">{admin?.email || 'Control Panel'}</p>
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
