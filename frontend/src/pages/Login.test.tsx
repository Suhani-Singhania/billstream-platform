import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from './Login';
import * as useAuthModule from '../context/useAuth';

vi.mock('../context/useAuth');

function renderLogin(authOverrides: Partial<ReturnType<typeof useAuthModule.useAuth>> = {}) {
  vi.mocked(useAuthModule.useAuth).mockReturnValue({
    token: null,
    profile: null,
    isAuthenticated: false,
    isInitializing: false,
    login: vi.fn(),
    logout: vi.fn(),
    ...authOverrides,
  });

  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Login />
    </MemoryRouter>
  );
}

describe('Login page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('submits the entered credentials to login()', async () => {
    const user = userEvent.setup();
    const login = vi.fn().mockResolvedValue(undefined);
    renderLogin({ login });

    await user.type(screen.getByLabelText(/username/i), 'alice');
    await user.type(screen.getByLabelText(/password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => expect(login).toHaveBeenCalledWith('alice', 'password123'));
  });

  it('shows the error message when login fails', async () => {
    const user = userEvent.setup();
    const login = vi.fn().mockRejectedValue(new Error('Invalid username or password'));
    renderLogin({ login });

    await user.type(screen.getByLabelText(/username/i), 'alice');
    await user.type(screen.getByLabelText(/password/i), 'wrong');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Invalid username or password')).toBeInTheDocument();
  });

  it('disables the submit button while the request is in flight', async () => {
    const user = userEvent.setup();
    // Intentionally never resolves - the assertion only cares about the pending state.
    const login = vi.fn(() => new Promise<void>(() => {}));
    renderLogin({ login });

    await user.type(screen.getByLabelText(/username/i), 'alice');
    await user.type(screen.getByLabelText(/password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled();
  });

  it('redirects to /dashboard when already authenticated', () => {
    renderLogin({ isAuthenticated: true });

    expect(screen.queryByLabelText(/username/i)).not.toBeInTheDocument();
  });
});
