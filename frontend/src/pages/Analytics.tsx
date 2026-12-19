import { useMemo, useState } from 'react';
import { BarChart3, TrendingUp, Calendar, CheckCircle2, XCircle, Layers, Activity } from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  BarChart, Bar, PieChart, Pie, Cell
} from 'recharts';
import { LoadingBlock, ErrorBlock } from '../components/AsyncState';
import { useFetch } from '../hooks/useFetch';
import RequestLog from '../components/RequestLog';
import type { AnalyticsData } from '../types/api';

const TIMEFRAMES = {
  '7d': { label: 'Last 7 Days', days: 7 },
  '30d': { label: 'Last 30 Days', days: 30 },
  'all': { label: 'All Time', days: Infinity },
} as const;

type TimeframeKey = keyof typeof TIMEFRAMES;

export default function Analytics() {
  const [timeframe, setTimeframe] = useState<TimeframeKey>('30d');
  const { data, isLoading, error, refetch } = useFetch<AnalyticsData>('/api/analytics');

  const windowedTimeline = useMemo(() => {
    const timeline = data?.timeline ?? [];
    const days = TIMEFRAMES[timeframe].days;
    return days === Infinity ? timeline : timeline.slice(-days);
  }, [data, timeframe]);

  if (isLoading) return <LoadingBlock label="Loading analytics..." />;
  if (error || !data) {
    return <ErrorBlock message={error ?? 'No analytics data returned.'} onRetry={refetch} />;
  }

  const totalRequests = data.successRequests + data.failureRequests;
  const successRate = totalRequests > 0 ? Math.round((data.successRequests / totalRequests) * 100) : 0;
  const endpointCount = Object.keys(data.topEndpoints).length;

  const statuses = [
    { name: 'Success (2xx)', value: data.successRequests, color: '#10b981' },
    { name: 'Failure (4xx/5xx)', value: data.failureRequests, color: '#ef4444' },
  ];
  const hasStatusData = statuses.some((s) => s.value > 0);

  const endpointBars = Object.entries(data.topEndpoints)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, calls]) => ({ name, calls }));

  const usageData = windowedTimeline.map((point) => ({ name: point.date, requests: point.count }));

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header with selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
            <BarChart3 className="text-indigo-400" size={32} /> Analytics Dashboard
          </h1>
          <p className="text-slate-400 mt-2">
            Live gateway request volume, endpoint distribution, and success/failure breakdown.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl self-start md:self-auto">
          <Calendar size={16} className="text-slate-400 ml-2" />
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value as TimeframeKey)}
            className="bg-transparent text-sm font-semibold text-slate-200 focus:outline-none pr-3 py-1 cursor-pointer"
          >
            {Object.entries(TIMEFRAMES).map(([key, { label }]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
        <div className="p-5 glass-panel rounded-2xl flex items-center gap-4 border border-slate-800/80">
          <div className="p-3 rounded-xl bg-indigo-500/10 text-indigo-400">
            <Activity size={22} />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Total Requests</p>
            <p className="text-2xl font-black text-white mt-1">{totalRequests.toLocaleString()}</p>
          </div>
        </div>

        <div className="p-5 glass-panel rounded-2xl flex items-center gap-4 border border-slate-800/80">
          <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-400">
            <CheckCircle2 size={22} />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Success Rate</p>
            <p className="text-2xl font-black text-white mt-1">{successRate}%</p>
          </div>
        </div>

        <div className="p-5 glass-panel rounded-2xl flex items-center gap-4 border border-slate-800/80">
          <div className="p-3 rounded-xl bg-rose-500/10 text-rose-400">
            <XCircle size={22} />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Failed Requests</p>
            <p className="text-2xl font-black text-white mt-1">{data.failureRequests.toLocaleString()}</p>
          </div>
        </div>

        <div className="p-5 glass-panel rounded-2xl flex items-center gap-4 border border-slate-800/80">
          <div className="p-3 rounded-xl bg-violet-500/10 text-violet-400">
            <Layers size={22} />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Endpoints Tracked</p>
            <p className="text-2xl font-black text-white mt-1">{endpointCount}</p>
          </div>
        </div>
      </div>

      {/* Main Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Usage volume AreaChart */}
        <div className="p-6 glass-panel rounded-2xl border border-slate-800 h-96 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <TrendingUp size={18} className="text-indigo-400" /> Gateway Request Volume
            </h3>
          </div>
          <div className="flex-grow w-full">
            {usageData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">No usage recorded in this window.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={usageData}>
                  <defs>
                    <linearGradient id="areaColor" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#090d16', borderColor: '#1e293b', borderRadius: '12px' }} />
                  <Area type="monotone" dataKey="requests" stroke="#6366f1" strokeWidth={3} fillOpacity={1} fill="url(#areaColor)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Status Codes PieChart */}
        <div className="p-6 glass-panel rounded-2xl border border-slate-800 h-96 flex flex-col justify-between">
          <h3 className="text-lg font-bold text-white mb-4">Request Status Distribution</h3>
          {!hasStatusData ? (
            <div className="flex-grow flex items-center justify-center text-sm text-slate-500">No requests recorded yet.</div>
          ) : (
            <div className="flex-grow w-full flex flex-col sm:flex-row items-center justify-around">
              <div className="w-48 h-48 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statuses.filter((s) => s.value > 0)}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={75}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {statuses.filter((s) => s.value > 0).map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => [`${value} calls`, 'Count']} contentStyle={{ backgroundColor: '#090d16', borderColor: '#1e293b', borderRadius: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-xs text-slate-400 uppercase tracking-widest font-bold">Total</span>
                  <span className="text-xl font-black text-white">{totalRequests.toLocaleString()}</span>
                </div>
              </div>

              <div className="space-y-2.5 mt-4 sm:mt-0 w-full sm:w-auto">
                {statuses.map((status) => (
                  <div key={status.name} className="flex items-center gap-3">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: status.color }}></span>
                    <span className="text-xs font-semibold text-slate-300 w-32">{status.name}</span>
                    <span className="text-xs text-slate-400 font-mono">
                      {totalRequests > 0 ? Math.round((status.value / totalRequests) * 100) : 0}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Top active endpoints Horizontal BarChart */}
        <div className="p-6 glass-panel rounded-2xl border border-slate-800 h-96 flex flex-col justify-between lg:col-span-2">
          <h3 className="text-lg font-bold text-white mb-4">Traffic by Endpoint</h3>
          <div className="flex-grow w-full">
            {endpointBars.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">No endpoint traffic recorded yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={endpointBars}
                  layout="vertical"
                  margin={{ top: 5, right: 10, left: 10, bottom: 5 }}
                >
                  <XAxis type="number" stroke="#64748b" fontSize={10} tickLine={false} allowDecimals={false} />
                  <YAxis dataKey="name" type="category" stroke="#64748b" fontSize={10} width={140} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#090d16', borderColor: '#1e293b', borderRadius: '12px' }} />
                  <Bar dataKey="calls" fill="#3b82f6" radius={[0, 4, 4, 0]} barSize={14} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <RequestLog />
    </div>
  );
}
