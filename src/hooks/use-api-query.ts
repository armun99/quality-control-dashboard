import { useEffect, useState } from "react";
import { useQuery, type UseQueryOptions } from "@tanstack/react-query";

/**
 * Prefer this for authenticated API reads so SSR does not call the API without cookies.
 */
export function useApiQuery<
  TQueryFnData,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends readonly unknown[] = readonly unknown[],
>(
  options: UseQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): ReturnType<typeof useQuery<TQueryFnData, TError, TData, TQueryKey>> {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return useQuery({
    ...options,
    enabled: mounted && (options.enabled ?? true),
  });
}
