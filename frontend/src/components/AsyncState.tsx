import { AlertTriangle, Loader2, RotateCw } from 'lucide-react';

export function LoadingBlock({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-slate-400">
      <Loader2 size={28} className="animate-spin text-indigo-400" />
      <p className="text-sm font-semibold">{label}</p>
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-center max-w-md mx-auto">
      <div className="p-3 rounded-2xl bg-rose-500/10 text-rose-400">
        <AlertTriangle size={24} />
      </div>
      <p className="text-sm font-semibold text-slate-200">Couldn't load this data</p>
      <p className="text-xs text-slate-400">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-2 flex items-center gap-1.5 px-4 py-2 bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition cursor-pointer"
        >
          <RotateCw size={13} /> Retry
        </button>
      )}
    </div>
  );
}
