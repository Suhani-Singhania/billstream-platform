import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { TrendingUp, Cpu, ShieldCheck, Database, Calendar, Layers } from 'lucide-react';
import KPICard from '../components/KPICard';
import { LoadingBlock, ErrorBlock } from '../components/AsyncState';
import { useFetch } from '../hooks/useFetch';
import { useAuth } from '../context/AuthContext';
import type { AnalyticsData, DashboardMetrics } from '../types/api';

export default function Overview() {
  const { profile } = useAuth();
  const dashboard = useFetch<DashboardMetrics>('/api/dashboard');
  const analytics = useFetch<AnalyticsData>('/api/analytics');

  const isLoading = dashboard.isLoading || analytics.isLoading;
  const error = dashboard.error ?? analytics.error;

  if (isLoading) return <LoadingBlock label="Loading dashboard..." />;
  if (error || !dashboard.data) {
    return (
      <ErrorBlock
        message={error ?? 'No dashboard data returned.'}
        onRetry={() => {
          dashboard.refetch();
          analytics.refetch();
        }}
      />
    );
  }

  const metrics = dashboard.data;
  const timeline = analytics.data?.timeline ?? [];
  const chartData = timeline.map((point) => ({ name: point.date, calls: point.count }));

  const topEndpoints = Object.entries(analytics.data?.topEndpoints ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Welcome Banner */}
      <div className="p-6 bg-gradient-to-r from-indigo-950 via-slate-900 to-slate-900 border border-slate-800 rounded-3xl relative overflow-hidden flex flex-col md:flex-row justify-between items-center gap-6">
        <div className="absolute right-0 top-0 translate-x-1/4 -translate-y-1/4 w-96 h-96 bg-indigo-500/5 rounded-full filter blur-3xl pointer-events-none"></div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            Welcome back{profile ? `, ${profile.username}` : ''} <span className="animate-wave inline-block">👋</span>
          </h2>
          <p className="text-slate-400 text-sm max-w-md">
            {profile?.companyName ?? 'Your workspace'}'s API gateway usage, live from the billing engine.
          </p>
        </div>
        <div className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl text-xs font-bold">
          <ShieldCheck size={16} /> All Services Operational
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <KPICard
          title="Total API Calls"
          value={metrics.totalRequests.toLocaleString()}
          icon={<Cpu className="text-indigo-400" size={20} />}
        />
        <KPICard
          title="Current Month Bill"
          value={`$${metrics.monthlyBill.toFixed(2)}`}
          icon={<Database className="text-purple-400" size={20} />}
        />
        <KPICard
          title="Active API Keys"
          value={String(metrics.activeApiKeys)}
          icon={<Cpu className="text-pink-400" size={20} />}
        />
        <KPICard
          title="Usage Quota"
          value={`${metrics.quotaUsed}%`}
          trend={metrics.quotaUsed >= 90 ? 'down' : 'neutral'}
          change={metrics.quotaUsed >= 90 ? 'Limit Warning' : undefined}
          icon={<Layers className="text-amber-400" size={20} />}
        />
      </div>

      {/* Chart container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Usage graph */}
        <div className="lg:col-span-8 p-6 glass-panel rounded-2xl border border-slate-800 h-96 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <TrendingUp size={18} className="text-indigo-400" /> Gateway Request Volume
            </h3>
            <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1 rounded-lg border border-slate-900 text-xs font-bold text-slate-400">
              <Calendar size={12} /> All Recorded Days
            </div>
          </div>
          <div className="flex-grow w-full">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                No usage recorded yet — traffic will appear here once requests hit the gateway.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="glowArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#090d16', borderColor: '#1e293b', borderRadius: '12px' }} />
                  <Area type="monotone" dataKey="calls" stroke="#6366f1" strokeWidth={3} fillOpacity={1} fill="url(#glowArea)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Top endpoints preview */}
        <div className="lg:col-span-4 p-6 glass-panel rounded-2xl border border-slate-800 flex flex-col h-96 justify-between">
          <div>
            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Layers size={16} className="text-emerald-400" /> Top Endpoints
            </h3>
            <p className="text-xs text-slate-400">Most-requested routes through the gateway</p>
          </div>

          <div className="flex-grow overflow-y-auto no-scrollbar space-y-3 mt-4">
            {topEndpoints.length === 0 ? (
              <p className="text-xs text-slate-500 mt-8 text-center">No endpoint traffic recorded yet.</p>
            ) : (
              topEndpoints.map(([endpoint, count]) => (
                <div key={endpoint} className="flex justify-between items-center bg-slate-900/40 p-3 rounded-xl border border-slate-900/60 hover:bg-slate-900/80 transition duration-200">
                  <p className="text-xs font-mono font-medium text-slate-200 truncate pr-3">{endpoint}</p>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-400 flex-shrink-0">
                    {count.toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
