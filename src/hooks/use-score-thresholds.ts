import { useApiQuery } from "@/hooks/use-api-query";
import {
  DEFAULT_SCORE_THRESHOLDS,
  fetchScoreThresholds,
  SCORE_THRESHOLDS_QUERY_KEY,
  type ScoreThresholds,
} from "@/lib/score-thresholds";

/** آستانه‌های سراسری از سرور — برای همه کاربران یکسان. */
export function useScoreThresholds(): ScoreThresholds {
  const { data } = useApiQuery({
    queryKey: SCORE_THRESHOLDS_QUERY_KEY,
    queryFn: fetchScoreThresholds,
    staleTime: 60_000,
  });

  return data ?? DEFAULT_SCORE_THRESHOLDS;
}
