import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Billing from './Billing';
import { renderWithClient } from '../test/renderWithClient';
import { api } from '../lib/api';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn() } };
});

const DASHBOARD_DATA = { activeApiKeys: 1, totalRequests: 1200, monthlyBill: 0.2, quotaUsed: 12, quotaLimit: 10000 };

describe('Billing page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the real quota limit from the API instead of a hardcoded value', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === '/api/dashboard') return Promise.resolve({ data: DASHBOARD_DATA });
      if (url === '/api/billing/invoices') return Promise.resolve({ data: [] });
      throw new Error(`unexpected url ${url}`);
    });

    renderWithClient(<Billing />);

    expect(await screen.findByText('10,000', { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/no invoices generated yet/i)).toBeInTheDocument();
  });

  it('renders invoice history rows from real data', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === '/api/dashboard') return Promise.resolve({ data: DASHBOARD_DATA });
      if (url === '/api/billing/invoices') {
        return Promise.resolve({
          data: [{ id: 7, totalRequests: 1200, amountDue: 0.2, status: 'PENDING', generatedAt: '2026-01-15T00:00:00' }],
        });
      }
      throw new Error(`unexpected url ${url}`);
    });

    renderWithClient(<Billing />);

    expect(await screen.findByText('INV-0007')).toBeInTheDocument();
    expect(screen.getByText('PENDING')).toBeInTheDocument();
  });

  it('generates an invoice and refetches the invoice list', async () => {
    const user = userEvent.setup();
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === '/api/dashboard') return Promise.resolve({ data: DASHBOARD_DATA });
      if (url === '/api/billing/invoices') return Promise.resolve({ data: [] });
      throw new Error(`unexpected url ${url}`);
    });
    vi.mocked(api.post).mockResolvedValueOnce({
      data: { id: 1, totalRequests: 1200, amountDue: 0.2, status: 'PENDING', generatedAt: '2026-01-15T00:00:00' },
    });

    renderWithClient(<Billing />);
    await screen.findByText(/no invoices generated yet/i);

    await user.click(screen.getByRole('button', { name: /generate invoice/i }));

    // Sent with an Idempotency-Key header so a double click or retry can't bill twice
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/billing/invoices/generate', undefined, {
        headers: { 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/) },
      }),
    );
    // React Query invalidates the cached invoice list, so GET /api/billing/invoices runs again.
    await waitFor(() => {
      const invoiceCalls = vi.mocked(api.get).mock.calls.filter(([url]) => url === '/api/billing/invoices');
      expect(invoiceCalls.length).toBeGreaterThanOrEqual(2);
    });
  });
});
