import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Sparkles, Receipt, FileText, Loader2 } from 'lucide-react';
import { LoadingBlock, ErrorBlock } from '../components/AsyncState';
import { useFetch } from '../hooks/useFetch';
import { api, getErrorMessage } from '../lib/api';
import { queryKeys } from '../lib/queryClient';
import type { DashboardMetrics, Invoice } from '../types/api';

const PLAN_TIERS = [
  { name: 'Hobby', price: '$0', requests: '100,000 requests / month', keys: '1 active API Key' },
  { name: 'Professional', price: '$49', requests: '1,000,000 requests / month', keys: 'Unlimited API Keys' },
  { name: 'Enterprise', price: 'Custom', requests: 'Custom volume allocations', keys: 'Dedicated gateway shards' },
];

export default function Billing() {
  const metrics = useFetch<DashboardMetrics>('/api/dashboard');
  const invoices = useFetch<Invoice[]>('/api/billing/invoices');
  const queryClient = useQueryClient();

  // Idempotency-Key for invoice generation. The key is kept until a request SUCCEEDS, so if a request
  // fails with a network error after the server already created the invoice, clicking again reuses the
  // same key and the backend returns that invoice instead of billing twice.
  const idempotencyKey = useRef<string | null>(null);
  const inFlight = useRef(false);
  const generate = useMutation({
    mutationFn: async () => {
      idempotencyKey.current ??= crypto.randomUUID();
      const { data } = await api.post<Invoice>('/api/billing/invoices/generate', undefined, {
        headers: { 'Idempotency-Key': idempotencyKey.current },
      });
      return data;
    },
    onSuccess: () => {
      idempotencyKey.current = null; // next click is a genuinely new invoice
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    },
  });
  const isGenerating = generate.isPending;
  const generateError = generate.error ? getErrorMessage(generate.error) : null;

  const isLoading = metrics.isLoading || invoices.isLoading;
  const error = metrics.error ?? invoices.error;

  if (isLoading) return <LoadingBlock label="Loading billing data..." />;
  if (error || !metrics.data) {
    return (
      <ErrorBlock
        message={error ?? 'No billing data returned.'}
        onRetry={() => {
          metrics.refetch();
          invoices.refetch();
        }}
      />
    );
  }

  const usagePercentage = Math.min(metrics.data.quotaUsed, 100);

  // A ref updates instantly (state only updates on the next render), so the second click of a fast
  // double-click is ignored here. The server-side Idempotency-Key is the backstop if one gets through.
  const handleGenerateInvoice = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    generate.mutate(undefined, { onSettled: () => { inFlight.current = false; } });
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
          <CreditCard className="text-indigo-400" size={32} /> Billing & Subscriptions
        </h1>
        <p className="text-slate-400 mt-2">
          Live quota usage and invoice history for {metrics.data.activeApiKeys} active API key
          {metrics.data.activeApiKeys === 1 ? '' : 's'}.
        </p>
      </div>

      {/* Overview stats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Quota breakdown */}
        <div className="lg:col-span-2 p-6 glass-panel rounded-2xl flex flex-col md:flex-row items-center gap-8 relative overflow-hidden border border-slate-800">
          <div className="absolute right-0 top-0 translate-x-1/4 -translate-y-1/4 w-72 h-72 bg-indigo-500/5 rounded-full filter blur-3xl"></div>

          <div className="relative w-36 h-36 flex-shrink-0 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90">
              <circle cx="72" cy="72" r="60" strokeWidth="10" stroke="rgba(255,255,255,0.05)" fill="transparent" />
              <circle
                cx="72" cy="72" r="60" strokeWidth="10"
                stroke="url(#indigoGrad)"
                strokeDasharray={377}
                strokeDashoffset={377 - (377 * usagePercentage) / 100}
                strokeLinecap="round"
                fill="transparent"
                className="transition-all duration-1000 ease-out"
              />
              <defs>
                <linearGradient id="indigoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#6366f1" />
                  <stop offset="100%" stopColor="#a855f7" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute flex flex-col items-center">
              <span className="text-3xl font-black text-white">{usagePercentage}%</span>
              <span className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">Used</span>
            </div>
          </div>

          <div className="flex-1 space-y-4">
            <div>
              <span className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-md">
                This Month
              </span>
              <h2 className="text-xl font-bold text-white mt-2">API Quota Usage</h2>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-slate-800/80 pt-4">
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Requests Used</p>
                <p className="text-xl font-bold text-white mt-1">
                  {metrics.data.totalRequests.toLocaleString()} <span className="text-xs font-normal text-slate-400">requests</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Soft Limit</p>
                <p className="text-xl font-bold text-white mt-1">
                  {metrics.data.quotaLimit.toLocaleString()} <span className="text-xs font-normal text-slate-400">requests</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Current Month Bill</p>
                <p className="text-xl font-bold text-white mt-1">${metrics.data.monthlyBill.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Active Keys</p>
                <p className="text-xl font-bold text-white mt-1">{metrics.data.activeApiKeys}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Invoice generation action */}
        <div className="p-6 bg-gradient-to-tr from-indigo-950 via-slate-900 to-slate-900 border border-slate-800/80 rounded-2xl relative overflow-hidden flex flex-col justify-between h-56 shadow-2xl">
          <div>
            <p className="text-[10px] text-indigo-300 uppercase tracking-widest font-bold">Billing Cycle</p>
            <h3 className="text-lg font-bold text-white mt-0.5">Close Out Current Cycle</h3>
            <p className="text-xs text-slate-400 mt-3 leading-relaxed">
              Generates an invoice from your recorded usage so far this cycle, based on the first-1000-free,
              then $0.001/request tier.
            </p>
          </div>
          <div>
            {generateError && <p className="text-xs text-rose-400 mb-2">{generateError}</p>}
            <button
              onClick={handleGenerateInvoice}
              disabled={isGenerating}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold transition text-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isGenerating ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
              {isGenerating ? 'Generating...' : 'Generate Invoice'}
            </button>
          </div>
        </div>
      </div>

      {/* Subscription Plans (reference pricing — not yet wired to a subscription/payments backend) */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <Sparkles className="text-indigo-400" size={20} /> Plan Tiers
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLAN_TIERS.map((plan) => (
            <div key={plan.name} className="p-6 glass-panel rounded-3xl border border-slate-800/60 flex flex-col justify-between gap-6">
              <div>
                <h3 className="text-lg font-bold text-white">{plan.name}</h3>
                <div className="mt-4">
                  <span className="text-3xl font-black text-white">{plan.price}</span>
                  {plan.price !== 'Custom' && <span className="text-slate-400 text-sm"> / month</span>}
                </div>
                <ul className="mt-6 space-y-3 text-sm text-slate-300">
                  <li>{plan.requests}</li>
                  <li>{plan.keys}</li>
                </ul>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Plan selection isn't connected to a subscription backend yet — this is reference pricing only.
        </p>
      </div>

      {/* Invoice History */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <Receipt className="text-indigo-400" size={20} /> Billing History
        </h2>

        <div className="glass-panel rounded-2xl overflow-hidden border border-slate-800">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60">
                  <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Invoice</th>
                  <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Generated</th>
                  <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Requests</th>
                  <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Amount</th>
                  <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {(invoices.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-sm text-slate-500">
                      No invoices generated yet.
                    </td>
                  </tr>
                ) : (
                  (invoices.data ?? []).map((invoice) => (
                    <tr key={invoice.id} className="hover:bg-slate-900/40 transition-colors">
                      <td className="px-6 py-4 font-mono font-semibold text-white">INV-{String(invoice.id).padStart(4, '0')}</td>
                      <td className="px-6 py-4 text-slate-300">{new Date(invoice.generatedAt).toLocaleDateString()}</td>
                      <td className="px-6 py-4 text-slate-300">{invoice.totalRequests.toLocaleString()}</td>
                      <td className="px-6 py-4 font-semibold text-slate-200">${invoice.amountDue.toFixed(2)}</td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          invoice.status === 'PAID'
                            ? 'bg-emerald-500/10 text-emerald-400'
                            : invoice.status === 'OVERDUE'
                            ? 'bg-rose-500/10 text-rose-400'
                            : 'bg-amber-500/10 text-amber-400'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            invoice.status === 'PAID' ? 'bg-emerald-400' : invoice.status === 'OVERDUE' ? 'bg-rose-400' : 'bg-amber-400'
                          }`}></span>
                          {invoice.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
