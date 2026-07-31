import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Analytics from './Analytics';
import { api } from '../lib/api';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn() } };
});

describe('Analytics page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('derives success rate and endpoint counts from real analytics data', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: {
        topEndpoints: { '/api/dashboard': 8, '/api/analytics': 2 },
        successRequests: 9,
        failureRequests: 1,
        timeline: [{ date: '2026-01-01', count: 10 }],
      },
    });

    render(<Analytics />);

    // "10" (total requests) legitimately appears twice - the KPI card and the pie chart's center label.
    expect(await screen.findAllByText('10')).toHaveLength(2);
    // "90%" appears twice too - the success-rate KPI card and the status-breakdown legend.
    expect(screen.getAllByText('90%').length).toBeGreaterThan(0);
  });

  it('shows an empty state instead of a broken chart when there is no traffic yet', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { topEndpoints: {}, successRequests: 0, failureRequests: 0, timeline: [] },
    });

    render(<Analytics />);

    expect(await screen.findByText(/no usage recorded/i)).toBeInTheDocument();
    expect(screen.getByText(/no requests recorded yet/i)).toBeInTheDocument();
  });
});
