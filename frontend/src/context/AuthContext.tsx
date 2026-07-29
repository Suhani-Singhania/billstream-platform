import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api, getErrorMessage, TOKEN_STORAGE_KEY } from '../lib/api';
import type { Profile } from '../types/api';

interface AuthContextValue {
  token: string | null;
  profile: Profile | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);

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
      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setToken(data.token);
    } catch (err) {
      throw new Error(getErrorMessage(err));
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Best-effort only: the token is discarded client-side regardless of whether this call succeeds
    }
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setProfile(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ token, profile, isAuthenticated: !!token, isInitializing, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
