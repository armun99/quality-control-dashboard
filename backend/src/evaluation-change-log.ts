export const TRACKED_EVAL_FIELDS = [
  "tone",
  "empathy_assurance",
  "problem_solving",
  "clarity",
  "final_score",
  "notes",
  "internal_notes",
  "tags",
  "chat_id",
  "chat_topic",
  "contact_channel",
  "period_type",
  "period_date",
] as const;

export type EvalChangeField = (typeof TRACKED_EVAL_FIELDS)[number];

export type ChangeEntry = {
  field: EvalChangeField;
  from: unknown;
  to: unknown;
};

function normalizeTags(value: unknown): string[] | null {
  if (value == null) return null;
  let arr: unknown[] = [];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      return null;
    }
  } else if (Array.isArray(value)) {
    arr = value;
  } else {
    return null;
  }
  const tags = arr.map(String).filter(Boolean).sort();
  return tags.length ? tags : null;
}

/** YYYY-MM-DD from Date or date-like string (avoids String(date).slice on MySQL Dates). */
function dateKeyFromValue(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const s = String(value);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1]! : null;
}

export function normalizeEvalValue(field: EvalChangeField, value: unknown): unknown {
  if (field === "tags") return normalizeTags(value);
  if (
    field === "tone" ||
    field === "empathy_assurance" ||
    field === "problem_solving" ||
    field === "clarity" ||
    field === "final_score"
  ) {
    if (value == null || value === "") return null;
    return Number(value);
  }
  if (field === "period_date") return dateKeyFromValue(value);
  if (value == null) return null;
  const s = String(value).trim();
  return s.length ? s : null;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return Object.is(a, b);
}

export function buildBaselineChanges(evalRow: Record<string, unknown>): ChangeEntry[] {
  return TRACKED_EVAL_FIELDS.map((field) => ({
    field,
    from: null,
    to: normalizeEvalValue(field, evalRow[field]),
  }));
}

export function diffEvaluationChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): ChangeEntry[] {
  const out: ChangeEntry[] = [];
  for (const field of TRACKED_EVAL_FIELDS) {
    const from = normalizeEvalValue(field, before[field]);
    const to = normalizeEvalValue(field, after[field]);
    if (!valuesEqual(from, to)) out.push({ field, from, to });
  }
  return out;
}

export function filterChangesForAgent(changes: ChangeEntry[]): ChangeEntry[] {
  return changes.filter((c) => c.field !== "internal_notes");
}
