export const EVAL_CATEGORY_WEIGHTS_STORAGE_KEY = "qc-eval-category-weights";

export const EVAL_SCORE_MIN = 0;
export const EVAL_SCORE_MAX = 10;

export const EVAL_CATEGORIES = [
  { key: "tone", label: "لحن", weight: 20 },
  { key: "empathy_assurance", label: "همدلی و ایجاد اطمینان", weight: 30 },
  { key: "problem_solving", label: "تشخیص و حل مسئله", weight: 30 },
  { key: "clarity", label: "وضوح و شفافیت", weight: 20 },
] as const;

export type EvalCategoryKey = (typeof EVAL_CATEGORIES)[number]["key"];

export type EvalScores = Record<EvalCategoryKey, number>;

export type EvalCategoryRow = {
  key: EvalCategoryKey;
  label: string;
  weight: number;
};

function parseStoredWeights(): Partial<Record<EvalCategoryKey, number>> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(EVAL_CATEGORY_WEIGHTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Partial<Record<EvalCategoryKey, number>>;
  } catch {
    return null;
  }
}

/** Merges baked-in labels with weights from localStorage (set in تنظیمات). SSR uses defaults only. */
export function getEvalCategoriesEffective(): EvalCategoryRow[] {
  const stored = parseStoredWeights();
  return EVAL_CATEGORIES.map((c) => {
    const w = stored?.[c.key];
    const weight =
      typeof w === "number" && Number.isFinite(w) ? Math.min(100, Math.max(0, w)) : c.weight;
    return { key: c.key, label: c.label, weight };
  });
}

export function persistEvalCategoryWeights(weights: Record<EvalCategoryKey, number>) {
  if (typeof window === "undefined") return;
  localStorage.setItem(EVAL_CATEGORY_WEIGHTS_STORAGE_KEY, JSON.stringify(weights));
}

/** Weighted average using effective weights (sum normalized). Matches defaults when nothing stored. */
export function computeFinalScore(scores: Partial<Record<string, number>>): number {
  const cats = getEvalCategoriesEffective();
  const wSum = cats.reduce((s, c) => s + c.weight, 0);
  if (wSum <= 0) return 0;
  const total = cats.reduce((sum, c) => sum + (Number(scores[c.key]) || 0) * c.weight, 0);
  return Number((total / wSum).toFixed(2));
}
