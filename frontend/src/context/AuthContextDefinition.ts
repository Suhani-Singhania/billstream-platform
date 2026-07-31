import { createContext } from 'react';
import type { Profile } from '../types/api';

export interface AuthContextValue {
  token: string | null;
  profile: Profile | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);
