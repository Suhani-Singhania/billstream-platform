import { QueryClient } from '@tanstack/react-query';

// React Query caches every GET by its URL. Pages that need the same data (Overview and Billing both
// read /api/dashboard) share one cached response instead of each fetching it again.
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000, // data counts as fresh for 30s: switching tabs doesn't refetch
        retry: 1,          // one automatic retry on network errors
        refetchOnWindowFocus: true,
      },
    },
  });
}

// Query keys used for cache invalidation after mutations
export const queryKeys = {
  dashboard: ['/api/dashboard'] as const,
  analytics: ['/api/analytics'] as const,
  invoices: ['/api/billing/invoices'] as const,
  apiKeys: ['/api/apikeys'] as const,
  usage: ['/api/usage'] as const,
};
