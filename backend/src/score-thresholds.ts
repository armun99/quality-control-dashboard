import { qOne } from "./db.js";

export const DEFAULT_SCORE_THRESHOLDS = {
  approvedMin: 8,
  warningMin: 6,
  criticalBelow: 5,
  needsTrainingBelow: 4,
} as const;

export type ScoreThresholds = {
  approvedMin: number;
  warningMin: number;
  criticalBelow: number;
  needsTrainingBelow: number;
};

const SCORE_THRESHOLD_KEYS = [
  "approvedMin",
  "warningMin",
  "criticalBelow",
  "needsTrainingBelow",
] as const;

export function normalizeScoreThresholds(raw: unknown): ScoreThresholds | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const key of SCORE_THRESHOLD_KEYS) {
    const n = Number(o[key]);
    if (!Number.isFinite(n)) return null;
    out[key] = Math.min(10, Math.max(0, n));
  }
  return out as ScoreThresholds;
}

export function isCriticalScore(
  score: number,
  thresholds: ScoreThresholds = DEFAULT_SCORE_THRESHOLDS,
): boolean {
  return Number.isFinite(score) && score < thresholds.criticalBelow;
}

export function isExcellentScore(
  score: number,
  thresholds: ScoreThresholds = DEFAULT_SCORE_THRESHOLDS,
): boolean {
  return Number.isFinite(score) && score >= thresholds.approvedMin;
}

const EVAL_PARAM_KEYS = ["tone", "empathy_assurance", "problem_solving", "clarity"] as const;

/** Read category scores; null/empty are skipped (do not treat null as 0). */
export function readEvaluationParamScores(
  row: Record<string, unknown> | null | undefined,
): number[] {
  if (!row) return [];
  const scores: number[] = [];
  for (const k of EVAL_PARAM_KEYS) {
    const v = row[k];
    if (v == null || v === "") continue;
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n)) scores.push(n);
  }
  return scores;
}

/** Critical if any category score is below criticalBelow; falls back to final_score. */
export function isCriticalEvaluation(
  row: Record<string, unknown> | null | undefined,
  thresholds: ScoreThresholds = DEFAULT_SCORE_THRESHOLDS,
): boolean {
  if (!row) return false;
  const scores = readEvaluationParamScores(row);
  if (scores.length > 0) {
    return scores.some((s) => s < thresholds.criticalBelow);
  }
  return isCriticalScore(Number(row.final_score ?? NaN), thresholds);
}

export async function readScoreThresholdsFromDb(): Promise<ScoreThresholds> {
  try {
    const row = await qOne<{ setting_value: unknown }>(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'score_thresholds' LIMIT 1",
    );
    if (!row?.setting_value) return { ...DEFAULT_SCORE_THRESHOLDS };
    let parsed: unknown = row.setting_value;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed) as unknown;
      } catch {
        return { ...DEFAULT_SCORE_THRESHOLDS };
      }
    }
    return normalizeScoreThresholds(parsed) ?? { ...DEFAULT_SCORE_THRESHOLDS };
  } catch (e) {
    console.error("[score-thresholds] read failed:", e);
    return { ...DEFAULT_SCORE_THRESHOLDS };
  }
}
