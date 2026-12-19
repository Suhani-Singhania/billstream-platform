import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from './AuthContext';
import { createWrapper } from '../test/renderWithClient';
import { useAuth } from './useAuth';
import { api, TOKEN_STORAGE_KEY } from '../lib/api';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn() },
  };
});

function AuthProbe() {
  const { isAuthenticated, isInitializing, profile, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="initializing">{String(isInitializing)}</span>
      <span data-testid="authenticated">{String(isAuthenticated)}</span>
      <span data-testid="profile">{profile?.username ?? 'none'}</span>
      <button onClick={() => login('alice', 'password123').catch(() => {})}>Login</button>
      <button onClick={() => logout()}>Logout</button>
    </div>
  );
}

function renderWithProvider() {
  return render(
    <AuthProvider>
      <AuthProbe />
    </AuthProvider>,
    { wrapper: createWrapper() },
  );
}

describe('AuthProvider / useAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('starts unauthenticated with no stored token', async () => {
    renderWithProvider();

    await waitFor(() => expect(screen.getByTestId('initializing')).toHaveTextContent('false'));
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
  });

  it('restores an authenticated session from a stored token', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'stored-token');
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { username: 'alice', email: 'alice@example.com', companyName: 'Acme', tenantId: 1, roles: ['ROLE_USER'] },
    });

    renderWithProvider();

    await waitFor(() => expect(screen.getByTestId('authenticated')).toHaveTextContent('true'));
    expect(screen.getByTestId('profile')).toHaveTextContent('alice');
    expect(api.get).toHaveBeenCalledWith('/api/auth/profile');
  });

  it('clears a stored token that no longer resolves to a valid session', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'stale-token');
    vi.mocked(api.get).mockRejectedValueOnce({ isAxiosError: true, response: { status: 401 } });

    renderWithProvider();

    await waitFor(() => expect(screen.getByTestId('initializing')).toHaveTextContent('false'));
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('login() stores the token and flips isAuthenticated to true', async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValueOnce({ data: { token: 'fresh-token' } });
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { username: 'alice', email: 'alice@example.com', companyName: 'Acme', tenantId: 1, roles: ['ROLE_USER'] },
    });

    renderWithProvider();
    await waitFor(() => expect(screen.getByTestId('initializing')).toHaveTextContent('false'));

    await user.click(screen.getByText('Login'));

    await waitFor(() => expect(screen.getByTestId('authenticated')).toHaveTextContent('true'));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('fresh-token');
    expect(api.post).toHaveBeenCalledWith('/api/auth/login', { username: 'alice', password: 'password123' });
  });

  it('logout() clears the token even if the server call fails', async () => {
    const user = userEvent.setup();
    localStorage.setItem(TOKEN_STORAGE_KEY, 'existing-token');
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { username: 'alice', email: 'alice@example.com', companyName: 'Acme', tenantId: 1, roles: ['ROLE_USER'] },
    });
    vi.mocked(api.post).mockRejectedValueOnce(new Error('network down'));

    renderWithProvider();
    await waitFor(() => expect(screen.getByTestId('authenticated')).toHaveTextContent('true'));

    await user.click(screen.getByText('Logout'));

    await waitFor(() => expect(screen.getByTestId('authenticated')).toHaveTextContent('false'));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });
});
