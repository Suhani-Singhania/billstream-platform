import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Overview from './Overview';
import { renderWithClient } from '../test/renderWithClient';
import { api } from '../lib/api';
import * as useAuthModule from '../context/useAuth';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn() } };
});
vi.mock('../context/useAuth');

describe('Overview page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuthModule.useAuth).mockReturnValue({
      token: 't', profile: { username: 'alice', email: 'a@x.com', companyName: 'Acme', tenantId: 1, roles: ['ROLE_USER'] },
      isAuthenticated: true, isInitializing: false, login: vi.fn(), logout: vi.fn(),
    });
  });

  it('renders real KPI values from the dashboard and analytics endpoints', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === '/api/dashboard') {
        return Promise.resolve({ data: { activeApiKeys: 3, totalRequests: 1500, monthlyBill: 0.5, quotaUsed: 15, quotaLimit: 10000 } });
      }
      if (url === '/api/analytics') {
        return Promise.resolve({ data: { topEndpoints: { '/api/dashboard': 5 }, successRequests: 5, failureRequests: 0, timeline: [{ date: '2026-01-01', count: 5 }] } });
      }
      throw new Error(`unexpected url ${url}`);
    });

    renderWithClient(<Overview />);

    expect(await screen.findByText('1,500')).toBeInTheDocument(); // totalRequests
    expect(screen.getByText('$0.50')).toBeInTheDocument(); // monthlyBill
    expect(screen.getByText('3')).toBeInTheDocument(); // activeApiKeys
    expect(screen.getByText('15%')).toBeInTheDocument(); // quotaUsed
    expect(screen.getByText('Welcome back, alice', { exact: false })).toBeInTheDocument();
  });

  it('shows an error state when the dashboard request fails', async () => {
    vi.mocked(api.get).mockRejectedValue({ isAxiosError: true, response: { status: 500, data: { error: 'server exploded' } } });

    renderWithClient(<Overview />);

    expect(await screen.findByText('server exploded')).toBeInTheDocument();
  });
});
