import { apiGet, apiPut } from "@/lib/api";

export type ScoreThresholdKey = "approvedMin" | "warningMin" | "criticalBelow" | "needsTrainingBelow";

export type ScoreThresholds = Record<ScoreThresholdKey, number>;

/** پیش‌فرض سراسری — اگر API در دسترس نباشد (مثلاً SSR). */
export const DEFAULT_SCORE_THRESHOLDS: ScoreThresholds = {
  approvedMin: 8,
  warningMin: 6,
  criticalBelow: 5,
  needsTrainingBelow: 4,
};

export const SCORE_THRESHOLDS_QUERY_KEY = ["score-thresholds"] as const;

export const SCORE_THRESHOLD_ROWS: {
  key: ScoreThresholdKey;
  label: string;
  color: string;
}[] = [
  { key: "approvedMin", label: "تایید (≥)", color: "bg-primary" },
  { key: "warningMin", label: "هشدار (≥)", color: "bg-warning" },
  { key: "criticalBelow", label: "بحرانی — پارامتر (<)", color: "bg-destructive" },
  { key: "needsTrainingBelow", label: "نیاز به آموزش (<)", color: "bg-muted-foreground" },
];

export function normalizeScoreThresholds(raw: unknown): ScoreThresholds {
  const out = { ...DEFAULT_SCORE_THRESHOLDS };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SCORE_THRESHOLDS) as ScoreThresholdKey[]) {
    const n = Number(o[key]);
    if (Number.isFinite(n)) {
      out[key] = Math.min(10, Math.max(0, n));
    }
  }
  return out;
}

export function fetchScoreThresholds(): Promise<ScoreThresholds> {
  return apiGet<ScoreThresholds>("/api/settings/score-thresholds").then(normalizeScoreThresholds);
}

export function saveScoreThresholds(thresholds: ScoreThresholds): Promise<ScoreThresholds> {
  return apiPut<ScoreThresholds>("/api/settings/score-thresholds", thresholds).then(
    normalizeScoreThresholds,
  );
}
