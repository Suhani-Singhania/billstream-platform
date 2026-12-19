import { useQuery } from '@tanstack/react-query';
import { api, getErrorMessage } from '../lib/api';

interface UseFetchState<T> {
  data: T | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
}

// Shared GET hook used by every dashboard page, backed by React Query: responses are cached by URL,
// shared between pages, deduplicated when requested twice at once, and refreshed when the tab
// regains focus. The return shape is kept simple so pages stay easy to read.
export function useFetch<T>(url: string): UseFetchState<T> {
  const query = useQuery({
    queryKey: [url],
    queryFn: async () => (await api.get<T>(url)).data,
  });

  return {
    data: query.data ?? null,
    isLoading: query.isPending,
    error: query.error ? getErrorMessage(query.error) : null,
    refetch: () => void query.refetch(),
  };
}
