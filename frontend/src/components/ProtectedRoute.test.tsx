import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import ProtectedRoute from './ProtectedRoute';
import * as useAuthModule from '../context/useAuth';

vi.mock('../context/useAuth');

function renderProtected(authOverrides: Partial<ReturnType<typeof useAuthModule.useAuth>>) {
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
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/dashboard" element={<ProtectedRoute><div>Secret Dashboard</div></ProtectedRoute>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('ProtectedRoute', () => {
  it('shows a loading state while the session is still being resolved', () => {
    renderProtected({ isInitializing: true });

    expect(screen.getByText(/loading session/i)).toBeInTheDocument();
    expect(screen.queryByText('Secret Dashboard')).not.toBeInTheDocument();
  });

  it('redirects to /login when not authenticated', () => {
    renderProtected({ isInitializing: false, isAuthenticated: false });

    expect(screen.getByText('Login Page')).toBeInTheDocument();
    expect(screen.queryByText('Secret Dashboard')).not.toBeInTheDocument();
  });

  it('renders the protected content when authenticated', () => {
    renderProtected({ isInitializing: false, isAuthenticated: true });

    expect(screen.getByText('Secret Dashboard')).toBeInTheDocument();
  });
});
