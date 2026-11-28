import { q } from "./db.js";
import { readScoreThresholdsFromDb } from "./score-thresholds.js";

export function parseYmdKey(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const s = val.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

/** Normalize ref search: strip # / EV- / dashes so EV-A1B2… matches UUID id. */
export function normalizeEvaluationRefQuery(raw: string): string {
  return raw.trim().toLowerCase().replace(/^#/, "").replace(/^ev-/, "").replace(/-/g, "");
}

/**
 * Match chat_id OR evaluation id / EV- code.
 * `filters.chat_id` is used as a general ref query from the conversations search box.
 */
function pushEvaluationRefSearch(
  conditions: string[],
  bind: unknown[],
  rawQuery: string,
): void {
  const raw = rawQuery.trim();
  if (!raw) return;
  const norm = normalizeEvaluationRefQuery(raw);
  const likeRaw = `%${raw}%`;
  const likeNorm = norm ? `%${norm}%` : likeRaw;
  conditions.push(
    `(chat_id LIKE ? OR REPLACE(LOWER(id), '-', '') LIKE ? OR LOWER(id) LIKE ?)`,
  );
  bind.push(likeRaw, likeNorm, `%${raw.toLowerCase()}%`);
}

export function normalizeRangeKeys(start: string, end: string): { lo: string; hi: string } {
  return start <= end ? { lo: start, hi: end } : { lo: end, hi: start };
}

/** Full rows for edit/detail — avoid on list pages. */
const FULL_EVAL_COLS = `*`;

const DASHBOARD_EVAL_COLS = `id, agent_id, evaluator_id, period_type, period_date, final_score,
  tone, empathy_assurance, problem_solving, clarity, notes, created_at`;

const PICKER_EVAL_COLS = `id, agent_id, period_date, final_score, chat_id, chat_topic`;

/**
 * List/management rows — never touch notes/internal_notes TEXT columns
 * (even `has_notes` expressions force MySQL to read those blobs and dominate TTFB).
 */
const LIST_EVAL_COLS = `id, agent_id, evaluator_id, chat_id, chat_topic, contact_channel,
  period_type, period_date, tone, empathy_assurance, problem_solving, clarity,
  final_score, tags, created_at, updated_at`;

/** Reports: include notes (needed for cards) but still column-scoped. */
const REPORT_EVAL_COLS = `id, agent_id, evaluator_id, chat_id, chat_topic, contact_channel,
  period_type, period_date, tone, empathy_assurance, problem_solving, clarity,
  final_score, tags, notes, internal_notes, created_at, updated_at`;

export type EvalView = "full" | "dashboard" | "picker" | "list" | "report";

export type EvalDateBy = "conversation" | "registered";

/** Hard cap so a runaway all-time query cannot hang the API. */
export const EVAL_LIST_MAX_LIMIT = 5000;
const EVAL_LIST_DEFAULT_LIMIT = 1500;
/**
 * Management list (`view=list`) max rows.
 * Was 400 — week and month both silently hit the same cap, so totals looked identical.
 */
const EVAL_LIST_VIEW_MAX_LIMIT = EVAL_LIST_MAX_LIMIT;
const EVAL_DASHBOARD_MAX_LIMIT = 20000;

/** Normalize Arabic/Persian yeh & kaf so name search matches either form. */
export function normalizePersianDigitsAndLetters(raw: string): string {
  return raw
    .replace(/\u064A/g, "\u06CC") // ي → ی
    .replace(/\u0643/g, "\u06A9") // ك → ک
    .replace(/\s+/g, " ")
    .trim();
}

export type EvalListFilters = {
  allTime?: boolean;
  start?: string;
  end?: string;
  date_by?: EvalDateBy;
  agent_id?: string;
  /** Substring match on support agent `profiles.full_name` (staff only). */
  agent_name?: string;
  evaluator_id?: string;
  chat_id?: string;
  period_type?: string;
  score_min?: number;
  score_max?: number;
  /** Filter by case type using score thresholds (any param < criticalBelow, or final ≥ approvedMin). */
  case?: "critical" | "excellent";
  view?: EvalView;
  /** Cap rows returned (clamped to EVAL_LIST_MAX_LIMIT). */
  limit?: number;
};

function colsForView(view: EvalView): string {
  if (view === "dashboard") return DASHBOARD_EVAL_COLS;
  if (view === "picker") return PICKER_EVAL_COLS;
  if (view === "list") return LIST_EVAL_COLS;
  if (view === "report") return REPORT_EVAL_COLS;
  return FULL_EVAL_COLS;
}

function resolveLimit(filters: EvalListFilters): number {
  const view = filters.view ?? "full";
  const max =
    view === "dashboard"
      ? EVAL_DASHBOARD_MAX_LIMIT
      : view === "list"
        ? EVAL_LIST_VIEW_MAX_LIMIT
        : EVAL_LIST_MAX_LIMIT;
  const raw = filters.limit;
  if (raw != null && Number.isFinite(raw) && raw > 0) {
    return Math.min(Math.floor(raw), max);
  }
  // Dashboard aggregates need a wider window; list/report stay capped.
  if (view === "dashboard") return EVAL_DASHBOARD_MAX_LIMIT;
  // Default list without an explicit limit: enough for typical week/month windows.
  if (view === "list") return EVAL_LIST_DEFAULT_LIMIT;
  // Unbounded all-time / chat search still gets a safety cap.
  if (filters.allTime) return EVAL_LIST_DEFAULT_LIMIT;
  return max;
}

export async function fetchAgentEvaluations(
  filters: EvalListFilters,
  opts: { isStaff: boolean; userId: string; actingUserId?: string },
): Promise<Record<string, unknown>[]> {
  const { fetchMockAgentEvaluations, shouldUseLocalMock } = await import("./local-dev-mock.js");
  const mockUserId = opts.actingUserId ?? opts.userId;
  if (shouldUseLocalMock(mockUserId)) {
    return fetchMockAgentEvaluations(filters, opts);
  }

  const view = filters.view ?? "full";
  const cols = colsForView(view);
  const limit = resolveLimit(filters);

  const conditions: string[] = [];
  const bind: unknown[] = [];

  if (opts.isStaff) {
    if (!filters.allTime) {
      const startK = parseYmdKey(filters.start);
      const endK = parseYmdKey(filters.end);
      if (startK && endK) {
        const { lo, hi } = normalizeRangeKeys(startK, endK);
        if (filters.date_by === "registered") {
          // Range on created_at so indexes can be used (avoid substr()).
          conditions.push("created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)");
          bind.push(`${lo} 00:00:00`, hi);
        } else {
          conditions.push("period_date >= ? AND period_date <= ?");
          bind.push(lo, hi);
        }
      }
    }

    if (filters.agent_id) {
      conditions.push("agent_id = ?");
      bind.push(filters.agent_id);
    }
    if (filters.agent_name) {
      const name = normalizePersianDigitsAndLetters(filters.agent_name);
      if (name) {
        // Try Persian + Arabic yeh/kaf forms so either spelling in DB matches.
        const arabicForm = name.replace(/\u06CC/g, "\u064A").replace(/\u06A9/g, "\u0643");
        conditions.push(`agent_id IN (
          SELECT id FROM profiles
          WHERE full_name LIKE ? OR full_name LIKE ?
        )`);
        bind.push(`%${name}%`, `%${arabicForm}%`);
      }
    }
    if (filters.evaluator_id) {
      conditions.push("evaluator_id = ?");
      bind.push(filters.evaluator_id);
    }
    if (filters.chat_id) {
      pushEvaluationRefSearch(conditions, bind, filters.chat_id);
    }
    if (filters.period_type) {
      conditions.push("period_type = ?");
      bind.push(filters.period_type);
    }
    if (filters.score_min != null && Number.isFinite(filters.score_min)) {
      conditions.push("final_score >= ?");
      bind.push(filters.score_min);
    }
    if (filters.score_max != null && Number.isFinite(filters.score_max)) {
      conditions.push("final_score <= ?");
      bind.push(filters.score_max);
    }
    if (filters.case === "critical" || filters.case === "excellent") {
      const thresholds = await readScoreThresholdsFromDb();
      if (filters.case === "critical") {
        const t = thresholds.criticalBelow;
        // Any parameter below threshold — matches isCriticalEvaluation().
        conditions.push(`(
          (tone IS NOT NULL AND tone < ?)
          OR (empathy_assurance IS NOT NULL AND empathy_assurance < ?)
          OR (problem_solving IS NOT NULL AND problem_solving < ?)
          OR (clarity IS NOT NULL AND clarity < ?)
          OR (
            tone IS NULL AND empathy_assurance IS NULL
            AND problem_solving IS NULL AND clarity IS NULL
            AND final_score < ?
          )
        )`);
        bind.push(t, t, t, t, t);
      } else {
        conditions.push("final_score >= ?");
        bind.push(thresholds.approvedMin);
      }
    }
  } else {
    conditions.push("agent_id = ?");
    bind.push(opts.userId);

    const startK = parseYmdKey(filters.start);
    const endK = parseYmdKey(filters.end);
    if (startK && endK) {
      const { lo, hi } = normalizeRangeKeys(startK, endK);
      conditions.push("period_date >= ? AND period_date <= ?");
      bind.push(lo, hi);
    }
    if (filters.chat_id) {
      pushEvaluationRefSearch(conditions, bind, filters.chat_id);
    }
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const orderBy =
    opts.isStaff && filters.date_by === "registered"
      ? "created_at DESC"
      : "period_date DESC, created_at DESC";
  const sql =
    cols === "*"
      ? `SELECT * FROM agent_evaluations ${where} ORDER BY ${orderBy} LIMIT ${limit}`
      : `SELECT ${cols} FROM agent_evaluations ${where} ORDER BY ${orderBy} LIMIT ${limit}`;

  let rows = await q<Record<string, unknown>>(sql, bind);

  if (!opts.isStaff) {
    rows = rows.map((r) => {
      const { internal_notes: _removed, ...rest } = r as Record<string, unknown> & {
        internal_notes?: unknown;
      };
      return rest;
    });
  }

  return rows;
}

export function parseEvalListFiltersFromQuery(
  query: Record<string, unknown>,
): EvalListFilters {
  const filters: EvalListFilters = {};
  if (query.all === "1") filters.allTime = true;

  const start = parseYmdKey(query.start);
  const end = parseYmdKey(query.end);
  if (start) filters.start = start;
  if (end) filters.end = end;

  if (typeof query.agent_id === "string" && query.agent_id.trim()) {
    filters.agent_id = query.agent_id.trim();
  }
  if (typeof query.agent_name === "string" && query.agent_name.trim()) {
    filters.agent_name = query.agent_name.trim().slice(0, 120);
  }
  if (typeof query.evaluator_id === "string" && query.evaluator_id.trim()) {
    filters.evaluator_id = query.evaluator_id.trim();
  }
  if (typeof query.chat_id === "string" && query.chat_id.trim()) {
    filters.chat_id = query.chat_id.trim();
  }
  if (typeof query.period_type === "string" && query.period_type.trim()) {
    filters.period_type = query.period_type.trim();
  }

  const smin = Number(query.score_min);
  if (query.score_min !== undefined && query.score_min !== "" && Number.isFinite(smin)) {
    filters.score_min = smin;
  }
  const smax = Number(query.score_max);
  if (query.score_max !== undefined && query.score_max !== "" && Number.isFinite(smax)) {
    filters.score_max = smax;
  }

  const viewRaw = String(query.view ?? "");
  if (
    viewRaw === "dashboard" ||
    viewRaw === "picker" ||
    viewRaw === "full" ||
    viewRaw === "list" ||
    viewRaw === "report"
  ) {
    filters.view = viewRaw;
  }

  const dateByRaw = String(query.date_by ?? "");
  if (dateByRaw === "registered" || dateByRaw === "conversation") {
    filters.date_by = dateByRaw;
  }

  const lim = Number(query.limit);
  if (query.limit !== undefined && query.limit !== "" && Number.isFinite(lim) && lim > 0) {
    filters.limit = lim;
  }

  const caseRaw = String(query.case ?? "");
  if (caseRaw === "critical" || caseRaw === "excellent") {
    filters.case = caseRaw;
  }

  return filters;
}
