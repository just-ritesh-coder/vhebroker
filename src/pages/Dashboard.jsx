import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, Truck, MapPin, TrendingUp,
  Plus, Search, UserPlus, ArrowRight,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { PrimaryButton } from '../components/Buttons';
import {
  SAMPLE_BROKERS, SAMPLE_VEHICLES,
} from '../data/sampleData';

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Vehicle type overview aggregation
const vehicleTypeCount = SAMPLE_VEHICLES.reduce((acc, v) => {
  acc[v.vehicle_type] = (acc[v.vehicle_type] || 0) + v.quantity;
  return acc;
}, {});

const TYPE_COLORS = {
  'Open Body': 'bg-blue-500',
  'Container': 'bg-emerald-500',
  'Trailer':   'bg-purple-500',
  'Other':     'bg-orange-500',
};

export default function Dashboard() {
  const navigate = useNavigate();

  const totalBrokers      = SAMPLE_BROKERS.length;
  const activeBrokers     = SAMPLE_BROKERS.filter((b) => b.status === 'active').length;
  const availableVehicles = SAMPLE_VEHICLES.reduce((sum, v) => sum + v.quantity, 0);
  const activeRoutesCount = new Set(SAMPLE_VEHICLES.map((v) => `${v.from_location}-${v.to_location}`)).size;

  const recentVehicles  = SAMPLE_VEHICLES.slice(0, 6);
  const totalTypeVehicles = Object.values(vehicleTypeCount).reduce((a, b) => a + b, 0);

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Veer Hanuman Express — Fleet overview and broker network"
        actions={
          <PrimaryButton onClick={() => navigate('/route-search')}>
            <Search className="w-4 h-4" /> Route Search
          </PrimaryButton>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <StatCard
          title="Total Transporters / Brokers"
          value={totalBrokers}
          subtitle="Registered network"
          icon={<Users className="w-5 h-5" />}
          color="navy"
          onClick={() => navigate('/brokers')}
        />
        <StatCard
          title="Active Transporters"
          value={activeBrokers}
          subtitle="Available for dispatch"
          icon={<TrendingUp className="w-5 h-5" />}
          color="green"
          onClick={() => navigate('/brokers')}
        />
        <StatCard
          title="Available Vehicles"
          value={availableVehicles}
          subtitle="Ready for loading"
          icon={<Truck className="w-5 h-5" />}
          color="blue"
          onClick={() => navigate('/vehicles')}
        />
        <StatCard
          title="Active Routes"
          value={activeRoutesCount}
          subtitle="Key transport corridors"
          icon={<MapPin className="w-5 h-5" />}
          color="purple"
          onClick={() => navigate('/route-search')}
        />
      </div>

      {/* Row 2: Recent Available Vehicles & Quick Actions / Fleet Type Mix */}
      <div className="grid grid-cols-3 gap-6 mb-6">
        {/* Recent Available Vehicles */}
        <div className="col-span-2 card">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-800">Recently Available Fleet</h2>
            <button
              onClick={() => navigate('/vehicles')}
              className="text-xs text-navy-600 font-medium hover:underline flex items-center gap-1"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-100">
                <tr>
                  {['Transporter', 'Route', 'Capacity', 'Type', 'Qty', 'Date', 'Status'].map((h) => (
                    <th key={h} className="table-header">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {recentVehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50 transition-colors">
                    <td className="table-cell font-medium text-slate-800 max-w-[130px] truncate">{v.company_name}</td>
                    <td className="table-cell font-medium text-slate-700 whitespace-nowrap">{v.from_location} → {v.to_location}</td>
                    <td className="table-cell font-medium text-slate-800">{v.weight_capacity}T</td>
                    <td className="table-cell">
                      <span className="inline-flex text-xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                        {v.vehicle_type}
                      </span>
                    </td>
                    <td className="table-cell font-semibold text-center">{v.quantity}</td>
                    <td className="table-cell text-slate-500">{formatDate(v.available_date)}</td>
                    <td className="table-cell"><StatusBadge status={v.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Fleet Composition & Quick Actions */}
        <div className="card">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-800">Fleet Type Breakdown</h2>
          </div>
          <div className="p-5 space-y-4">
            {Object.entries(vehicleTypeCount).map(([type, count]) => {
              const pct = totalTypeVehicles > 0 ? Math.round((count / totalTypeVehicles) * 100) : 0;
              return (
                <div key={type}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-600 font-medium">{type}</span>
                    <span className="text-slate-500">{count} vehicles ({pct}%)</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${TYPE_COLORS[type] || 'bg-slate-400'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Actions */}
          <div className="px-5 pb-5 space-y-2 border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Quick Actions</p>
            <button
              onClick={() => navigate('/brokers')}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-slate-700 hover:bg-navy-50 hover:text-navy-700 transition-colors border border-slate-200"
            >
              <UserPlus className="w-4 h-4 text-navy-500" /> Add New Transporter / Broker
            </button>
            <button
              onClick={() => navigate('/vehicles')}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-slate-700 hover:bg-navy-50 hover:text-navy-700 transition-colors border border-slate-200"
            >
              <Plus className="w-4 h-4 text-navy-500" /> Add Available Vehicle
            </button>
            <button
              onClick={() => navigate('/route-search')}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-slate-700 hover:bg-navy-50 hover:text-navy-700 transition-colors border border-slate-200"
            >
              <Search className="w-4 h-4 text-navy-500" /> Route Matching Search
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
