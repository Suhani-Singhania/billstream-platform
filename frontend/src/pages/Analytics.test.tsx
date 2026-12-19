import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Analytics from './Analytics';
import { renderWithClient } from '../test/renderWithClient';
import { api } from '../lib/api';
import type { AxiosRequestConfig } from 'axios';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn() } };
});

const EMPTY_LOG = { items: [], nextCursor: null };

function mockApi(analytics: unknown, usagePages: Record<string, unknown> = { first: EMPTY_LOG }) {
  vi.mocked(api.get).mockImplementation((url: string, config?: AxiosRequestConfig) => {
    if (url === '/api/analytics') return Promise.resolve({ data: analytics });
    if (url === '/api/usage') {
      const cursor = (config?.params as { cursor?: number } | undefined)?.cursor;
      return Promise.resolve({ data: usagePages[cursor ? String(cursor) : 'first'] });
    }
    throw new Error(`unexpected url ${url}`);
  });
}

describe('Analytics page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('derives success rate and endpoint counts from real analytics data', async () => {
    mockApi({
      topEndpoints: { '/api/dashboard': 8, '/api/analytics': 2 },
      successRequests: 9,
      failureRequests: 1,
      timeline: [{ date: '2026-01-01', count: 10 }],
    });

    renderWithClient(<Analytics />);

    // "10" (total requests) legitimately appears twice - the KPI card and the pie chart's center label.
    expect(await screen.findAllByText('10')).toHaveLength(2);
    // "90%" appears twice too - the success-rate KPI card and the status-breakdown legend.
    expect(screen.getAllByText('90%').length).toBeGreaterThan(0);
  });

  it('shows an empty state instead of a broken chart when there is no traffic yet', async () => {
    mockApi({ topEndpoints: {}, successRequests: 0, failureRequests: 0, timeline: [] });

    renderWithClient(<Analytics />);

    expect(await screen.findByText(/no usage recorded/i)).toBeInTheDocument();
    expect(screen.getByText(/no requests recorded yet/i)).toBeInTheDocument();
    expect(await screen.findByText(/no gateway requests logged yet/i)).toBeInTheDocument();
  });

  it('shows the request log and loads older pages with the cursor', async () => {
    const user = userEvent.setup();
    mockApi(
      { topEndpoints: {}, successRequests: 0, failureRequests: 0, timeline: [] },
      {
        first: {
          items: [{ id: 50, endpoint: '/api/dashboard', method: 'GET', statusCode: 200, requestTime: '2026-01-02T10:00:00' }],
          nextCursor: 50,
        },
        '50': {
          items: [{ id: 49, endpoint: '/api/billing/invoices', method: 'GET', statusCode: 429, requestTime: '2026-01-02T09:00:00' }],
          nextCursor: null,
        },
      },
    );

    renderWithClient(<Analytics />);

    expect(await screen.findByText('/api/dashboard')).toBeInTheDocument();
    expect(screen.queryByText('/api/billing/invoices')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /load more/i }));

    expect(await screen.findByText('/api/billing/invoices')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/api/usage', { params: { limit: 20, cursor: 50 } });
    // Last page reached: the button disappears
    await waitFor(() => expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument());
  });
});
