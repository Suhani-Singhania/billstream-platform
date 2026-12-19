import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, getErrorMessage, TOKEN_STORAGE_KEY } from '../lib/api';
import type { Profile } from '../types/api';
import { AuthContext } from './AuthContextDefinition';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const queryClient = useQueryClient();

  const loadProfile = useCallback(async () => {
    const { data } = await api.get<Profile>('/api/auth/profile');
    setProfile(data);
    return data;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!token) {
        setIsInitializing(false);
        return;
      }
      try {
        await loadProfile();
      } catch {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setProfile(null);
        }
      } finally {
        if (!cancelled) setIsInitializing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Intentionally only re-runs when the token itself changes (e.g. after login), not on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const login = useCallback(async (username: string, password: string) => {
    try {
      const { data } = await api.post<{ token: string }>('/api/auth/login', { username, password });
      queryClient.clear(); // never show a previous session's cached data to a new login
      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setToken(data.token);
    } catch (err) {
      throw new Error(getErrorMessage(err), { cause: err });
    }
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Best-effort only: the token is discarded client-side regardless of whether this call succeeds
    }
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    queryClient.clear(); // drop this tenant's cached data so the next user can't see it
    setToken(null);
    setProfile(null);
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{ token, profile, isAuthenticated: !!token, isInitializing, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}
