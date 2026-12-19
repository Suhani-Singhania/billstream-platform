import { useInfiniteQuery } from '@tanstack/react-query';
import { ListOrdered, Loader2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { queryKeys } from '../lib/queryClient';
import type { UsagePage } from '../types/api';

const PAGE_SIZE = 20;

// Recent gateway requests, newest first. Uses cursor (keyset) pagination: each page asks for rows
// older than the last id we've seen, and "Load more" appends the next page.
export default function RequestLog() {
  const log = useInfiniteQuery({
    queryKey: queryKeys.usage,
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }) =>
      (await api.get<UsagePage>('/api/usage', {
        params: { limit: PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) },
      })).data,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });

  const rows = log.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-white flex items-center gap-2">
        <ListOrdered className="text-indigo-400" size={20} /> Recent Requests
      </h2>
      <div className="glass-panel rounded-2xl overflow-hidden border border-slate-800">
        {log.isPending ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">Loading requests...</p>
        ) : log.isError ? (
          <p className="px-6 py-10 text-center text-sm text-rose-400">{getErrorMessage(log.error)}</p>
        ) : rows.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">No gateway requests logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60">
                  <th className="px-6 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Time</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Method</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Endpoint</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-900/40 transition-colors">
                    <td className="px-6 py-3 text-sm text-slate-400">{new Date(r.requestTime).toLocaleString()}</td>
                    <td className="px-6 py-3 font-mono text-xs text-slate-300">{r.method}</td>
                    <td className="px-6 py-3 font-mono text-xs text-slate-200">{r.endpoint}</td>
                    <td className="px-6 py-3">
                      <span className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                        r.statusCode < 300 ? 'bg-emerald-500/10 text-emerald-400'
                          : r.statusCode === 429 ? 'bg-amber-500/10 text-amber-400'
                          : 'bg-rose-500/10 text-rose-400'
                      }`}>{r.statusCode}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {log.hasNextPage && (
        <button
          onClick={() => log.fetchNextPage()}
          disabled={log.isFetchingNextPage}
          className="flex items-center gap-2 mx-auto px-5 py-2 bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-200 rounded-xl text-sm font-semibold transition cursor-pointer disabled:opacity-60"
        >
          {log.isFetchingNextPage && <Loader2 size={14} className="animate-spin" />}
          Load more
        </button>
      )}
    </div>
  );
}
