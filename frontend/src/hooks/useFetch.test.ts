import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFetch } from './useFetch';
import { createWrapper } from '../test/renderWithClient';
import { api } from '../lib/api';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn() } };
});

describe('useFetch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts in a loading state, then resolves with data', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: { hello: 'world' } });

    const { result } = renderHook(() => useFetch<{ hello: string }>('/api/thing'), { wrapper: createWrapper() });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeNull();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data).toEqual({ hello: 'world' });
    expect(result.current.error).toBeNull();
  });

  it('exposes a human-readable error message on failure', async () => {
    vi.mocked(api.get).mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 500, data: { error: 'boom' } },
    });

    const { result } = renderHook(() => useFetch('/api/thing'), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('boom');
    expect(result.current.data).toBeNull();
  });

  it('refetch() re-runs the request', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { count: 1 } });

    const { result } = renderHook(() => useFetch('/api/thing'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(api.get).toHaveBeenCalledTimes(1);

    result.current.refetch();

    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });
});
