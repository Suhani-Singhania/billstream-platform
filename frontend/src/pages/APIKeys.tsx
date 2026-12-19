import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Key, Copy, Check, Trash2, Plus, Eye, EyeOff, ShieldAlert, Sparkles, Loader2 } from 'lucide-react';
import { LoadingBlock, ErrorBlock } from '../components/AsyncState';
import { useFetch } from '../hooks/useFetch';
import { api, getErrorMessage } from '../lib/api';
import { queryKeys } from '../lib/queryClient';
import type { ApiKey } from '../types/api';

export default function APIKeys() {
  const { data, isLoading, error, refetch } = useFetch<ApiKey[]>('/api/apikeys');

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isRevealModalOpen, setIsRevealModalOpen] = useState(false);
  const [copiedKeyId, setCopiedKeyId] = useState<number | 'new_reveal' | null>(null);
  const [visibleKeyIds, setVisibleKeyIds] = useState<number[]>([]);

  const [keyName, setKeyName] = useState('');
  const [createdKeyVal, setCreatedKeyVal] = useState('');
  const queryClient = useQueryClient();
  // After any key change, refresh the key list and the dashboard's "active keys" count.
  const refreshKeys = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.apiKeys });
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
  };

  const createKey = useMutation({
    mutationFn: async (name: string) => (await api.post<ApiKey>('/api/apikeys', { name })).data,
    onSuccess: (created) => {
      setCreatedKeyVal(created.apiKey);
      setIsCreateModalOpen(false);
      setIsRevealModalOpen(true);
      setKeyName('');
      refreshKeys();
    },
  });

  const revokeKey = useMutation({
    mutationFn: async (id: number) => (await api.delete<ApiKey>(`/api/apikeys/${id}`)).data,
    onSuccess: refreshKeys,
    onError: (err) => alert(getErrorMessage(err)),
  });

  const isCreating = createKey.isPending;
  const createError = createKey.error ? getErrorMessage(createKey.error) : null;
  const revokingId = revokeKey.isPending ? revokeKey.variables : null;

  if (isLoading) return <LoadingBlock label="Loading API keys..." />;
  if (error) return <ErrorBlock message={error} onRetry={refetch} />;

  const keys = data ?? [];
  const activeCount = keys.filter((k) => k.active).length;
  const revokedCount = keys.length - activeCount;

  const handleCopy = (val: string, id: number | 'new_reveal') => {
    navigator.clipboard.writeText(val);
    setCopiedKeyId(id);
    setTimeout(() => setCopiedKeyId(null), 2000);
  };

  const toggleVisibility = (id: number) => {
    setVisibleKeyIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    createKey.mutate(keyName);
  };

  const handleRevoke = (id: number) => {
    if (!confirm('Are you absolutely sure you want to revoke this API key? Applications using this key will immediately fail to authenticate.')) {
      return;
    }
    revokeKey.mutate(id);
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
            <Key className="text-indigo-400" size={32} /> API Keys
          </h1>
          <p className="text-slate-400 mt-2">
            Manage your credentials to authenticate client requests to the BillStream gateway.
          </p>
        </div>
        <button
          onClick={() => { createKey.reset(); setIsCreateModalOpen(true); }}
          className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-indigo-500 to-violet-600 text-white rounded-xl font-semibold shadow-lg hover:shadow-indigo-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 self-start md:self-auto cursor-pointer"
        >
          <Plus size={20} /> Create New Key
        </button>
      </div>

      {/* Grid Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="p-6 glass-panel rounded-2xl relative overflow-hidden">
          <div className="absolute right-0 bottom-0 translate-x-3 translate-y-3 opacity-5 text-indigo-400">
            <Key size={120} />
          </div>
          <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Active Keys</p>
          <p className="text-4xl font-extrabold mt-3 text-white">{activeCount}</p>
        </div>
        <div className="p-6 glass-panel rounded-2xl relative overflow-hidden">
          <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Revoked Keys</p>
          <p className="text-4xl font-extrabold mt-3 text-white">{revokedCount}</p>
        </div>
        <div className="p-6 glass-panel rounded-2xl relative overflow-hidden">
          <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Total Keys</p>
          <p className="text-4xl font-extrabold mt-3 text-white">{keys.length}</p>
        </div>
      </div>

      {/* Keys Table Container */}
      <div className="glass-panel rounded-2xl overflow-hidden border border-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/60">
                <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Key Name</th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Token</th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Created</th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Status</th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {keys.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-sm text-slate-500">
                    No API keys yet — create one to start authenticating gateway requests.
                  </td>
                </tr>
              ) : (
                keys.map((key) => {
                  const isVisible = visibleKeyIds.includes(key.id);
                  const maskedValue = `${key.apiKey.slice(0, 8)}${'•'.repeat(16)}${key.apiKey.slice(-4)}`;
                  const displayValue = isVisible ? key.apiKey : maskedValue;

                  return (
                    <tr key={key.id} className="hover:bg-slate-900/40 transition-colors">
                      <td className="px-6 py-4 font-semibold text-white">{key.name}</td>
                      <td className="px-6 py-4 font-mono text-sm tracking-tight text-slate-300">
                        <div className="flex items-center gap-2">
                          <span>{displayValue}</span>
                          {key.active && (
                            <>
                              <button
                                onClick={() => toggleVisibility(key.id)}
                                className="text-slate-500 hover:text-slate-300 transition cursor-pointer"
                                title={isVisible ? 'Hide Key' : 'Reveal Key'}
                              >
                                {isVisible ? <EyeOff size={15} /> : <Eye size={15} />}
                              </button>
                              <button
                                onClick={() => handleCopy(key.apiKey, key.id)}
                                className="text-slate-500 hover:text-slate-300 transition cursor-pointer"
                                title="Copy to Clipboard"
                              >
                                {copiedKeyId === key.id ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-slate-400 text-sm">{new Date(key.createdAt).toLocaleDateString()}</td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          key.active ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${key.active ? 'bg-emerald-400' : 'bg-rose-400'}`}></span>
                          {key.active ? 'active' : 'revoked'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {key.active && (
                          <button
                            onClick={() => handleRevoke(key.id)}
                            disabled={revokingId === key.id}
                            className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg hover:bg-rose-500/10 transition cursor-pointer disabled:opacity-50"
                            title="Revoke Key"
                          >
                            {revokingId === key.id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Creation Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md" onClick={() => setIsCreateModalOpen(false)}></div>
          <div className="relative glass-panel-glow w-full max-w-md p-8 rounded-3xl overflow-hidden shadow-2xl">
            <h2 className="text-2xl font-bold text-white mb-2 flex items-center gap-2">
              <Sparkles className="text-indigo-400" size={24} /> Create API Key
            </h2>
            <p className="text-sm text-slate-400 mb-6">Create a credential to begin proxying requests through the platform.</p>

            {createError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-5">
              <div>
                <label className="block text-sm font-semibold text-slate-300 mb-2">Key Name</label>
                <input
                  type="text"
                  placeholder="e.g. Mobile Application Client"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
                  required
                />
              </div>

              <div className="flex gap-3 justify-end pt-4 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-5 py-2.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 rounded-xl font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-semibold transition cursor-pointer disabled:opacity-60 flex items-center gap-2"
                >
                  {isCreating && <Loader2 size={14} className="animate-spin" />}
                  Generate Key
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Secret Key Reveal Modal */}
      {isRevealModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md" onClick={() => setIsRevealModalOpen(false)}></div>
          <div className="relative glass-panel-glow w-full max-w-md p-8 rounded-3xl overflow-hidden shadow-2xl">
            <h2 className="text-2xl font-bold text-white mb-2 flex items-center gap-2">
              <ShieldAlert className="text-amber-400 animate-bounce" size={24} /> Copy Your API Key
            </h2>
            <p className="text-sm text-slate-400 mb-6">
              For security, this key is only displayed **once**. Save it immediately in a secure location.
            </p>

            <div className="bg-slate-950 p-4 rounded-xl font-mono text-sm tracking-tight border border-slate-800 text-slate-100 break-all select-all flex items-start justify-between gap-4 mb-6">
              <span>{createdKeyVal}</span>
              <button
                onClick={() => handleCopy(createdKeyVal, 'new_reveal')}
                className="text-slate-400 hover:text-white p-1 hover:bg-slate-800 rounded transition cursor-pointer"
                title="Copy API Key"
              >
                {copiedKeyId === 'new_reveal' ? <Check size={18} className="text-emerald-400" /> : <Copy size={18} />}
              </button>
            </div>

            <button
              onClick={() => setIsRevealModalOpen(false)}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-semibold transition text-center cursor-pointer"
            >
              I have stored it securely
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
