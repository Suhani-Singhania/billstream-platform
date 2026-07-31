import { useCallback, useEffect, useState } from 'react';
import { api, getErrorMessage } from '../lib/api';

interface UseFetchState<T> {
  data: T | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
}

// Shared GET-and-track-loading/error hook used by every dashboard page wired to a live endpoint.
export function useFetch<T>(url: string): UseFetchState<T> {
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // Resetting loading/error at the start of each fetch is the standard data-fetching effect pattern
    // (react.dev/learn/you-might-not-need-an-effect#fetching-data). It runs once per url/reloadToken
    // change, not in response to state set inside this effect, so it doesn't cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoading(true);
    setError(null);

    api
      .get<T>(url)
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [url, reloadToken]);

  const refetch = useCallback(() => setReloadToken((n) => n + 1), []);

  return { data, isLoading, error, refetch };
}
