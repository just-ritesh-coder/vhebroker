import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Loader2, MapPin, RotateCcw, Search, TrendingUp, UserPlus, Users } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatCard from '../components/StatCard';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import usePullToRefresh from '../hooks/usePullToRefresh';
import { brokerService } from '../services/brokerService';
import { partyService } from '../services/partyService';

export default function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [partyStats, setPartyStats] = useState(null);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const data = await brokerService.stats();
      const parties = await partyService.stats().catch(() => null);
      if (id !== requestId.current) return;
      if (data.activeRoutesCount == null) {
        const routes = await brokerService.routeStats().catch(() => null);
        if (id !== requestId.current) return;
        setStats({ ...data, activeRoutesCount: routes?.activeRoutesCount });
      } else {
        setStats(data);
      }
      setPartyStats(parties);
    } catch (err) {
      if (id === requestId.current) setError(err.message || 'Failed to load broker statistics.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => { requestId.current += 1; };
  }, [refresh]);

  const pullToRefresh = usePullToRefresh(refresh, loading);
  const openBrokers = () => navigate('/brokers');

  return (
    <div {...pullToRefresh}>
      <PageHeader
        title="Dashboard"
        subtitle="Broker network and supported routes"
        actions={
          <SecondaryButton onClick={refresh} disabled={loading}>
            <RotateCcw className="w-4 h-4" aria-hidden="true" /> Refresh
          </SecondaryButton>
        }
      />

      {error && (
        <p role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 mb-4 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" aria-hidden="true" />
          Unable to load broker statistics. {error}
        </p>
      )}

      <div className="grid grid-cols-1 min-[640px]:grid-cols-2 desktop:grid-cols-3 gap-2 desktop:gap-4 mb-5" aria-busy={loading}>
        <StatCard title="Total Brokers" value={stats?.totalBrokers ?? '—'}
          icon={<Users className="w-5 h-5" />} color="navy" onClick={openBrokers} />
        <StatCard title="Active Brokers" value={stats?.activeBrokers ?? '—'}
          icon={<TrendingUp className="w-5 h-5" />} color="green" onClick={openBrokers} />
        <StatCard title="Supported Routes" value={stats?.activeRoutesCount ?? '—'}
          icon={<MapPin className="w-5 h-5" />} color="purple" onClick={() => navigate('/route-search')} />
      </div>

      <section aria-label="Proposal email overview" className="mb-5">
        <h2 className="text-sm font-semibold text-slate-800 mb-2">Proposal Email Overview</h2>
        <div className="grid grid-cols-2 desktop:grid-cols-4 gap-2 desktop:gap-4">
          <StatCard title="Total Parties" value={partyStats?.totalParties ?? '—'} icon={<Users className="w-5 h-5" />} color="navy" onClick={() => navigate('/parties')} />
          <StatCard title="Active Automations" value={partyStats?.activeAutomations ?? '—'} icon={<TrendingUp className="w-5 h-5" />} color="green" onClick={() => navigate('/parties?automation=active')} />
          <StatCard title="Emails Sent" value={partyStats?.proposalEmailsSent ?? '—'} icon={<TrendingUp className="w-5 h-5" />} color="purple" onClick={() => navigate('/parties')} />
          <StatCard title="Failed Emails" value={partyStats?.failedEmails ?? '—'} icon={<AlertTriangle className="w-5 h-5" />} color="orange" onClick={() => navigate('/parties?automation=failed')} />
        </div>
      </section>

      {loading && (
        <p role="status" className="mb-4 flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading broker statistics…
        </p>
      )}

      <section aria-label="Quick actions" className="card p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-800">Quick Actions</h2>
        <div className="flex flex-wrap gap-2.5">
          <PrimaryButton onClick={() => navigate('/brokers?add=1')}>
            <UserPlus className="w-4 h-4" aria-hidden="true" /> Add Broker
          </PrimaryButton>
          <SecondaryButton onClick={() => navigate('/route-search')}>
            <Search className="w-4 h-4" aria-hidden="true" /> Route Enquiry
          </SecondaryButton>
        </div>
      </section>
    </div>
  );
}
