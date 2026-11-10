import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, Truck, MapPin, TrendingUp,
  Plus, Search, UserPlus, ArrowRight, AlertTriangle, RotateCcw,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { PrimaryButton } from '../components/Buttons';
import { brokerService } from '../services/brokerService';
import { vehicleService } from '../services/vehicleService';

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

const TYPE_COLORS = {
  'Open Body': 'bg-blue-500',
  'Container': 'bg-emerald-500',
  'Trailer':   'bg-purple-500',
  'Other':     'bg-orange-500',
};

export default function Dashboard() {
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState(null);

  const [recentVehicles, setRecentVehicles] = useState([]);
  const [activeRoutesCount, setActiveRoutesCount] = useState(0);
  const [typeBreakdown, setTypeBreakdown] = useState({});
  const [totalFleetCount, setTotalFleetCount] = useState(0);

  const fetchDashboardData = async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      // 1. Fetch overview stats (totalBrokers, activeBrokers, availableVehicles, activeRoutesCount)
      const statsData = await brokerService.stats();
      setStats(statsData);

      // 2. Fetch distinct corridor count from endpoint
      try {
        const routeData = await brokerService.routeStats();
        setActiveRoutesCount(routeData?.activeRoutesCount ?? statsData?.activeRoutesCount ?? 0);
      } catch (_) {
        setActiveRoutesCount(statsData?.activeRoutesCount ?? 0);
      }

      // 3. Fetch recent vehicles: Available or Partially Available, newest first, max 6
      const vehicleData = await vehicleService.list({
        limit: 6,
        sort: 'newest',
        availabilityStatus: 'Available,Partially Available',
      });
      setRecentVehicles(vehicleData?.vehicles || []);

      // 4. Fetch fleet breakdown by vehicleType from API
      try {
        const vehicleStatsData = await vehicleService.stats();
        setTypeBreakdown(vehicleStatsData?.breakdown || {});
        setTotalFleetCount(vehicleStatsData?.totalVehicles || 0);
      } catch (_) {
        setTypeBreakdown({});
        setTotalFleetCount(0);
      }
    } catch (err) {
      setStatsError(err.message || 'Failed to load dashboard data');
    } finally {
      setStatsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const totalBrokers      = stats ? stats.totalBrokers : 0;
  const activeBrokers     = stats ? stats.activeBrokers : 0;
  const availableVehicles = stats ? stats.availableVehicles : 0;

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

      {/* Online-only error banner with Retry */}
      {statsError && (
        <div className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between text-xs text-red-700 shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span className="font-medium">Unable to load dashboard data: {statsError}</span>
          </div>
          <button
            onClick={fetchDashboardData}
            className="flex items-center gap-1.5 px-3 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded-lg font-semibold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <StatCard
          title="Total Transporters / Brokers"
          value={statsLoading ? '—' : totalBrokers}
          subtitle="Registered network"
          icon={<Users className="w-5 h-5" />}
          color="navy"
          onClick={() => navigate('/brokers')}
        />
        <StatCard
          title="Active Transporters"
          value={statsLoading ? '—' : activeBrokers}
          subtitle="Available for dispatch"
          icon={<TrendingUp className="w-5 h-5" />}
          color="green"
          onClick={() => navigate('/brokers')}
        />
        <StatCard
          title="Available Vehicles"
          value={statsLoading ? '—' : availableVehicles}
          subtitle="Ready for loading"
          icon={<Truck className="w-5 h-5" />}
          color="blue"
          onClick={() => navigate('/vehicles')}
        />
        <StatCard
          title="Active Corridors"
          value={statsLoading ? '—' : activeRoutesCount}
          subtitle="Distinct service corridors"
          icon={<MapPin className="w-5 h-5" />}
          color="purple"
          onClick={() => navigate('/brokers')}
        />
      </div>

      {/* Row 2: Recent Available Vehicles & Quick Actions / Fleet Type Mix */}
      <div className="grid grid-cols-3 gap-6 mb-6">
        {/* Recent Available Vehicles */}
        <div className="col-span-2 card">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">Recently Available Fleet</h2>
              <p className="text-[11px] text-slate-400">Available and partially available vehicles from active brokers</p>
            </div>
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
                  {['Transporter', 'Routes from Broker', 'Capacity', 'Type', 'Available / Total', 'Date', 'Status'].map((h) => (
                    <th key={h} className="table-header">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {recentVehicles.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-10 text-xs text-slate-400 italic">
                      No vehicles available currently.
                    </td>
                  </tr>
                ) : (
                  recentVehicles.map((v) => {
                    const vId = v.id || v._id;
                    const avail = v.available_quantity ?? v.availableQuantity ?? 0;
                    const total = v.quantity ?? v.totalQuantity ?? 0;
                    const brokerRoutes = v.brokerSummary?.routes || v.broker_routes || [];
                    const specificRoutes = (v.servesAllRoutes === false || v.serves_all_routes === false) ? (v.routes || []) : null;
                    const displayRoutes = specificRoutes !== null ? specificRoutes : brokerRoutes;
                    const firstRoute = displayRoutes.length > 0 ? displayRoutes[0] : null;
                    const remainingRoutesCount = displayRoutes.length - 1;

                    return (
                      <tr key={vId} className="hover:bg-slate-50 transition-colors">
                        {/* Transporter / Broker */}
                        <td className="table-cell font-semibold text-slate-800 max-w-[140px] truncate">
                          {v.company_name || v.brokerSummary?.companyName || '—'}
                        </td>

                        {/* Routes from Broker (Corridors) */}
                        <td className="table-cell text-xs">
                          {firstRoute ? (
                            <div className="flex items-center gap-1 font-medium text-slate-700 truncate max-w-[170px]">
                              <span>{firstRoute.from} → {firstRoute.to}</span>
                              {remainingRoutesCount > 0 && (
                                <span className="inline-block text-[10px] text-navy-600 bg-navy-50 border border-navy-200 px-1.5 py-0.2 rounded font-semibold whitespace-nowrap">
                                  +{remainingRoutesCount}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic text-[11px]">No corridors</span>
                          )}
                        </td>

                        {/* Capacity */}
                        <td className="table-cell font-bold text-slate-800">
                          {v.weight_capacity || v.capacityTons}T
                        </td>

                        {/* Vehicle Type */}
                        <td className="table-cell">
                          <span className="inline-flex text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full">
                            {v.vehicle_type || v.vehicleType}
                          </span>
                        </td>

                        {/* Quantity */}
                        <td className="table-cell font-medium text-slate-700">
                          <strong className={avail > 0 ? 'text-emerald-700' : 'text-rose-600'}>{avail}</strong> of {total}
                        </td>

                        {/* Available Date */}
                        <td className="table-cell text-slate-500 text-xs">
                          {formatDate(v.available_date || v.availableDate)}
                        </td>

                        {/* Status */}
                        <td className="table-cell">
                          <StatusBadge status={v.availabilityStatus || v.status} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Fleet Composition & Quick Actions */}
        <div className="card">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-800">Fleet Type Breakdown</h2>
            <p className="text-[11px] text-slate-400">Total operational fleet across all registered active brokers</p>
          </div>
          <div className="p-5 space-y-4">
            {Object.keys(typeBreakdown).length === 0 ? (
              <p className="text-xs text-slate-400 italic text-center py-6">No vehicles recorded yet.</p>
            ) : (
              Object.entries(typeBreakdown).map(([type, count]) => {
                const pct = totalFleetCount > 0 ? Math.round((count / totalFleetCount) * 100) : 0;
                return (
                  <div key={type}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-700 font-medium">{type}</span>
                      <span className="text-slate-500 font-semibold">{count} ({pct}%)</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${TYPE_COLORS[type] || 'bg-navy-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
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
