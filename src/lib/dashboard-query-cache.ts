/** React Query tuning for dashboard & leaderboard — fast revisits, fewer API calls. */
export const DASHBOARD_QUERY_STALE_MS = 2 * 60 * 1000;
export const DASHBOARD_QUERY_GC_MS = 15 * 60 * 1000;

export const dashboardQueryCacheOptions = {
  staleTime: DASHBOARD_QUERY_STALE_MS,
  gcTime: DASHBOARD_QUERY_GC_MS,
  /** Avoid refetch when user switches browser tabs back to the app. */
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const;
