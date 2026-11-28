import { DEFAULT_SCORE_THRESHOLDS, type ScoreThresholds } from "@/lib/score-thresholds";

/** @deprecated از آستانه سرور (`criticalBelow`) استفاده کنید */
export const CRITICAL_SCORE_MAX = DEFAULT_SCORE_THRESHOLDS.criticalBelow;

/** @deprecated از آستانه سرور (`approvedMin`) استفاده کنید */
export const EXCELLENT_SCORE_MIN = DEFAULT_SCORE_THRESHOLDS.approvedMin;

export function isCriticalScore(score: number, thresholds?: ScoreThresholds): boolean {
  const criticalBelow = (thresholds ?? DEFAULT_SCORE_THRESHOLDS).criticalBelow;
  return Number.isFinite(score) && score < criticalBelow;
}

const EVAL_PARAM_KEYS = ["tone", "empathy_assurance", "problem_solving", "clarity"] as const;

/** Read category scores; null/empty are skipped (do not treat null as 0). */
function readEvaluationParamScores(row: Record<string, unknown>): number[] {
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
  thresholds?: ScoreThresholds,
): boolean {
  if (!row) return false;
  const t = thresholds ?? DEFAULT_SCORE_THRESHOLDS;
  const scores = readEvaluationParamScores(row);
  if (scores.length > 0) {
    return scores.some((s) => s < t.criticalBelow);
  }
  return isCriticalScore(Number(row.final_score ?? NaN), t);
}

export function isExcellentScore(score: number, thresholds?: ScoreThresholds): boolean {
  const approvedMin = (thresholds ?? DEFAULT_SCORE_THRESHOLDS).approvedMin;
  return Number.isFinite(score) && score >= approvedMin;
}

/** کلاس‌های ردیف/کارت برای موارد بحرانی */
export function criticalEvaluationSurfaceClass(): string {
  return "bg-destructive/[0.07] border-destructive/25 hover:bg-destructive/10 dark:bg-destructive/12 dark:border-destructive/35 dark:hover:bg-destructive/15";
}

/** رنگ امتیاز برای موارد بحرانی */
export function criticalEvaluationScoreClass(): string {
  return "text-destructive";
}

/** کلاس ردیف جدول برای موارد بحرانی */
export function criticalEvaluationRowClass(): string {
  return "bg-destructive/[0.07] hover:bg-destructive/10 dark:bg-destructive/12 dark:hover:bg-destructive/15 border-destructive/20";
}

/** کلاس‌های ردیف/کارت برای موارد عالی */
export function excellentEvaluationSurfaceClass(): string {
  return "bg-emerald-500/[0.07] border-emerald-500/25 hover:bg-emerald-500/10 dark:bg-emerald-500/12 dark:border-emerald-500/35 dark:hover:bg-emerald-500/15";
}
