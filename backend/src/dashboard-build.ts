import { q, qOne } from "./db.js";
import { fetchAgentEvaluations, normalizeRangeKeys, parseYmdKey } from "./evaluation-query.js";
import { isCriticalEvaluation, readScoreThresholdsFromDb } from "./score-thresholds.js";

export type DashboardPreset = "all" | "today" | "7d" | "30d" | "custom";

function dateKeyFromValue(value: unknown): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = new Date(String(value ?? ""));
  if (!Number.isNaN(d.getTime())) return toLocalDateKey(d);
  return String(value ?? "").slice(0, 10);
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isAllTime(startKey: string, endKey: string): boolean {
  return startKey === "all" && endKey === "all";
}

function isInRange(dateKey: string, startKey: string, endKey: string): boolean {
  if (isAllTime(startKey, endKey)) return true;
  return dateKey >= startKey && dateKey <= endKey;
}

function enumerateDateKeysInRange(startKey: string, endKey: string): string[] {
  const start = new Date(startKey);
  const end = new Date(endKey);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];

  const keys: string[] = [];
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  const endDate = new Date(end);
  endDate.setHours(0, 0, 0, 0);

  while (cursor <= endDate) {
    keys.push(toLocalDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return keys;
}

function buildChartDateKeys(
  preset: DashboardPreset,
  startKey: string,
  endKey: string,
  keysFromData: Iterable<string>,
): string[] {
  if (preset === "all") {
    return [...new Set(keysFromData)].filter(Boolean).sort();
  }
  return enumerateDateKeysInRange(startKey, endKey);
}

function scoreBucket(score: number): string {
  if (score < 3) return "۰-۲";
  if (score < 5) return "۳-۴";
  if (score < 7) return "۵-۶";
  if (score < 9) return "۷-۸";
  return "۹-۱۰";
}

const DIST_LABELS = ["۰-۲", "۳-۴", "۵-۶", "۷-۸", "۹-۱۰"];

const PARAM_KEYS = ["tone", "empathy_assurance", "problem_solving", "clarity"] as const;

export function parseDashboardRangeQuery(query: Record<string, unknown>): {
  preset: DashboardPreset;
  startKey: string;
  endKey: string;
} {
  const presetRaw = String(query.preset ?? "7d");
  const preset = (
    ["all", "today", "7d", "30d", "custom"].includes(presetRaw) ? presetRaw : "7d"
  ) as DashboardPreset;

  if (preset === "all") return { preset, startKey: "all", endKey: "all" };

  const today = toLocalDateKey(new Date());

  if (preset === "today") return { preset, startKey: today, endKey: today };

  if (preset === "7d") {
    const start = new Date();
    start.setDate(start.getDate() - 6);
    return { preset, startKey: toLocalDateKey(start), endKey: today };
  }

  if (preset === "30d") {
    const start = new Date();
    start.setDate(start.getDate() - 29);
    return { preset, startKey: toLocalDateKey(start), endKey: today };
  }

  const start = parseYmdKey(query.start) ?? today;
  const end = parseYmdKey(query.end) ?? today;
  const { lo, hi } = normalizeRangeKeys(start, end);
  return { preset, startKey: lo, endKey: hi };
}

async function loadUsersDirectory() {
  const profiles = await q<Record<string, unknown>>(
    `SELECT id, full_name, email, is_active, avatar_url, created_at FROM profiles ORDER BY created_at DESC`,
  );
  const roles = await q<{ id: string; user_id: string; role: string }>(
    `SELECT id, user_id, role FROM user_roles`,
  );
  return {
    profiles: profiles.map((row) => ({
      ...row,
      is_active: Boolean(Number(row.is_active)),
    })),
    roles,
  };
}

export async function buildManagerDashboard(preset: DashboardPreset, startKey: string, endKey: string) {
  const scoreThresholds = await readScoreThresholdsFromDb();
  const { profiles, roles } = await loadUsersDirectory();

  const allTime = isAllTime(startKey, endKey);
  const agentEvaluations = await fetchAgentEvaluations(
    {
      allTime,
      start: allTime ? undefined : startKey,
      end: allTime ? undefined : endKey,
      view: "dashboard",
    },
    { isStaff: true, userId: "" },
  );

  const rollup = await q<{
    evaluator_id: string;
    total_count: number;
    last_activity: string | null;
  }>(
    `SELECT evaluator_id, COUNT(*) AS total_count, MAX(substr(created_at, 1, 10)) AS last_activity
     FROM agent_evaluations GROUP BY evaluator_id`,
  );
  const rollupMap = new Map(
    rollup.map((r) => [
      String(r.evaluator_id),
      { total_count: Number(r.total_count), last_activity: r.last_activity },
    ]),
  );

  let reviewsInRange: Array<Record<string, unknown>> = [];
  if (!allTime) {
    const { lo, hi } = normalizeRangeKeys(startKey, endKey);
    reviewsInRange = await q<Record<string, unknown>>(
      `SELECT id, agent_id, final_score, created_at, status
       FROM reviews
       WHERE substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ?
       ORDER BY created_at DESC`,
      [lo, hi],
    );
  } else {
    reviewsInRange = await q<Record<string, unknown>>(
      `SELECT id, agent_id, final_score, created_at, status FROM reviews ORDER BY created_at DESC`,
    );
  }

  const supportIds = new Set(
    roles.filter((r) => r.role === "support_agent").map((r) => String(r.user_id)),
  );
  const supportAgentsCount = profiles.filter((p) => supportIds.has(String(p.id))).length;

  const profileById = new Map(profiles.map((p) => [String(p.id), p]));

  const dailyEvaluations = agentEvaluations.filter((e) => String(e.period_type ?? "") === "daily");

  const rangeRows = dailyEvaluations.filter((e) =>
    isInRange(dateKeyFromValue(e.period_date), startKey, endKey),
  );

  const evaluationsInRange = agentEvaluations.filter((e) =>
    isInRange(dateKeyFromValue(e.period_date), startKey, endKey),
  );

  const avgScore =
    rangeRows.length > 0
      ? rangeRows.reduce((s, r) => s + Number(r.final_score ?? 0), 0) / rangeRows.length
      : 0;

  const lowScoreEvaluationsCount =
    rangeRows.length > 0
      ? rangeRows.filter((e) => isCriticalEvaluation(e, scoreThresholds)).length
      : reviewsInRange.filter((r) => isCriticalEvaluation(r, scoreThresholds)).length;

  const dailyMap = new Map<string, { total: number; count: number }>();
  dailyEvaluations.forEach((e) => {
    const key = dateKeyFromValue(e.period_date);
    if (!isInRange(key, startKey, endKey)) return;
    const current = dailyMap.get(key) ?? { total: 0, count: 0 };
    current.total += Number(e.final_score ?? 0);
    current.count += 1;
    dailyMap.set(key, current);
  });

  if (dailyMap.size === 0) {
    reviewsInRange.forEach((r) => {
      const key = dateKeyFromValue(r.created_at);
      const current = dailyMap.get(key) ?? { total: 0, count: 0 };
      current.total += Number(r.final_score ?? 0);
      current.count += 1;
      dailyMap.set(key, current);
    });
  }

  const trendData = buildChartDateKeys(preset, startKey, endKey, dailyMap.keys()).map((key) => {
    const row = dailyMap.get(key);
    const avg = row && row.count > 0 ? Number((row.total / row.count).toFixed(2)) : 0;
    return { key, score: avg, reviews: row?.count ?? 0 };
  });

  const rankingScores = new Map<
    string,
    {
      name: string;
      count: number;
      finalTotal: number;
      toneTotal: number;
      empathyTotal: number;
      problemTotal: number;
      clarityTotal: number;
    }
  >();
  rangeRows.forEach((e) => {
    const agentId = String(e.agent_id);
    const profile = profileById.get(agentId);
    if (!profile) return;
    const existing = rankingScores.get(agentId) ?? {
      name: String(profile.full_name),
      count: 0,
      finalTotal: 0,
      toneTotal: 0,
      empathyTotal: 0,
      problemTotal: 0,
      clarityTotal: 0,
    };
    existing.finalTotal += Number(e.final_score ?? 0);
    existing.toneTotal += Number(e.tone ?? 0);
    existing.empathyTotal += Number(e.empathy_assurance ?? 0);
    existing.problemTotal += Number(e.problem_solving ?? 0);
    existing.clarityTotal += Number(e.clarity ?? 0);
    existing.count += 1;
    rankingScores.set(agentId, existing);
  });

  const ranking = Array.from(rankingScores.values())
    .map((a) => ({
      name: a.name,
      score: Number((a.finalTotal / Math.max(a.count, 1)).toFixed(2)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const leaderboard = profiles
    .filter((p) => supportIds.has(String(p.id)))
    .map((p) => {
      const agentId = String(p.id);
      const stats = rankingScores.get(agentId);
      const evaluationCount = stats?.count ?? 0;
      const avg = (total: number) =>
        evaluationCount > 0 ? Number((total / evaluationCount).toFixed(2)) : null;
      return {
        id: agentId,
        name: String(p.full_name ?? "—"),
        avgScore: stats ? avg(stats.finalTotal) : null,
        evaluationCount,
        paramAvgs: {
          tone: stats ? avg(stats.toneTotal) : null,
          empathy_assurance: stats ? avg(stats.empathyTotal) : null,
          problem_solving: stats ? avg(stats.problemTotal) : null,
          clarity: stats ? avg(stats.clarityTotal) : null,
        },
      };
    });

  const PARAM_LABELS: Record<(typeof PARAM_KEYS)[number], string> = {
    tone: "لحن",
    empathy_assurance: "همدلی و ایجاد اطمینان",
    problem_solving: "تشخیص و حل مسئله",
    clarity: "وضوح و شفافیت",
  };

  const paramBreakdown = PARAM_KEYS.map((key) => ({
    label: PARAM_LABELS[key],
    avg:
      rangeRows.length > 0
        ? Number(
            (rangeRows.reduce((s, e) => s + Number(e[key] ?? 0), 0) / rangeRows.length).toFixed(1),
          )
        : 0,
  }));

  const qcExpertIds = new Set(roles.filter((r) => r.role === "qc_expert").map((r) => String(r.user_id)));

  const qcPerformanceEvaluations = allTime
    ? agentEvaluations
    : await fetchAgentEvaluations(
        { allTime: true, view: "dashboard", limit: 20000 },
        { isStaff: true, userId: "" },
      );

  const qcStats = profiles
    .filter((p) => qcExpertIds.has(String(p.id)))
    .map((qc) => {
      const evaluatorId = String(qc.id);
      const roll = rollupMap.get(evaluatorId);
      const windowEvaluated = qcPerformanceEvaluations.filter(
        (e) =>
          String(e.evaluator_id) === evaluatorId &&
          isInRange(dateKeyFromValue(e.created_at), startKey, endKey),
      );
      const windowAvg =
        windowEvaluated.length > 0
          ? windowEvaluated.reduce((sum, e) => sum + Number(e.final_score ?? 0), 0) /
            windowEvaluated.length
          : 0;

      return {
        id: evaluatorId,
        name: String(qc.full_name ?? "—"),
        windowCount: windowEvaluated.length,
        totalCount: roll?.total_count ?? 0,
        windowAvg,
        lastActivity: roll?.last_activity ?? null,
      };
    })
    .sort(
      (a, b) =>
        b.windowCount - a.windowCount ||
        b.totalCount - a.totalCount ||
        a.name.localeCompare(b.name, "fa"),
    );

  return {
    supportAgentsCount,
    metrics: {
      avgScore,
      lowScoreEvaluationsCount,
      reviewsInRangeCount: evaluationsInRange.length,
      hasRangeRows: rangeRows.length > 0,
      trendData,
      ranking,
      paramBreakdown,
      qcStats,
      leaderboard,
    },
  };
}

export async function buildObjectionDashboardMetrics(startKey: string, endKey: string) {
  const allTime = isAllTime(startKey, endKey);

  const pendingRow = await qOne<{ cnt: unknown }>(
    `SELECT COUNT(*) AS cnt FROM evaluation_objections WHERE status = 'pending'`,
  );
  const pending = Number(pendingRow?.cnt ?? 0);

  let reviewed = 0;
  if (allTime) {
    const reviewedRow = await qOne<{ cnt: unknown }>(
      `SELECT COUNT(*) AS cnt FROM evaluation_objections WHERE status IN ('approved', 'rejected')`,
    );
    reviewed = Number(reviewedRow?.cnt ?? 0);
  } else {
    const { lo, hi } = normalizeRangeKeys(startKey, endKey);
    const reviewedRow = await qOne<{ cnt: unknown }>(
      `SELECT COUNT(*) AS cnt
       FROM evaluation_objections
       WHERE status IN ('approved', 'rejected')
         AND reviewed_at IS NOT NULL
         AND substr(reviewed_at, 1, 10) >= ? AND substr(reviewed_at, 1, 10) <= ?`,
      [lo, hi],
    );
    reviewed = Number(reviewedRow?.cnt ?? 0);
  }

  return { pending, reviewed };
}

export async function buildQcDashboard(
  preset: DashboardPreset,
  startKey: string,
  endKey: string,
  evaluatorUserId: string,
) {
  const scoreThresholds = await readScoreThresholdsFromDb();
  const allTime = isAllTime(startKey, endKey);

  const agentEvaluations = await fetchAgentEvaluations(
    {
      allTime,
      start: allTime ? undefined : startKey,
      end: allTime ? undefined : endKey,
      view: "dashboard",
      evaluator_id: evaluatorUserId,
    },
    { isStaff: true, userId: evaluatorUserId, actingUserId: evaluatorUserId },
  );

  const evaluationsInRange = agentEvaluations.filter((e) =>
    isInRange(dateKeyFromValue(e.period_date), startKey, endKey),
  );

  const avgScoreGiven =
    evaluationsInRange.length > 0
      ? Number(
          (
            evaluationsInRange.reduce((sum, e) => sum + Number(e.final_score ?? 0), 0) /
            evaluationsInRange.length
          ).toFixed(1),
        )
      : 0;

  const objectionMetrics = await buildObjectionDashboardMetrics(startKey, endKey);

  const pendingQueue = await q<Record<string, unknown>>(
    `SELECT id, customer_name, agent_id, channel, status, started_at
     FROM conversations WHERE status = 'pending'
     ORDER BY started_at DESC LIMIT 8`,
  );

  const profiles = await q<{ id: string; full_name: string }>(
    `SELECT id, full_name FROM profiles`,
  );

  const dailyEvaluations = agentEvaluations.filter((e) => String(e.period_type ?? "") === "daily");

  const dayBuckets = new Map<string, { total: number; count: number }>();
  if (preset !== "all") {
    enumerateDateKeysInRange(startKey, endKey).forEach((key) => {
      dayBuckets.set(key, { total: 0, count: 0 });
    });
  }

  dailyEvaluations.forEach((e) => {
    const key = dateKeyFromValue(e.period_date);
    if (!isInRange(key, startKey, endKey)) return;
    const bucket = dayBuckets.get(key) ?? { total: 0, count: 0 };
    bucket.total += Number(e.final_score ?? 0);
    bucket.count += 1;
    dayBuckets.set(key, bucket);
  });

  const dailyData = Array.from(dayBuckets.entries()).map(([dateKey, bucket]) => ({
    dateKey,
    avgScore: bucket.count > 0 ? Number((bucket.total / bucket.count).toFixed(2)) : 0,
    evaluations: bucket.count,
  }));

  const distCounts = new Map(DIST_LABELS.map((l) => [l, 0]));
  const rangeEvalRows = dailyEvaluations.filter((e) =>
    isInRange(dateKeyFromValue(e.period_date), startKey, endKey),
  );

  rangeEvalRows.forEach((e) => {
    const bucket = scoreBucket(Number(e.final_score ?? 0));
    distCounts.set(bucket, (distCounts.get(bucket) ?? 0) + 1);
  });

  const distData = DIST_LABELS.map((label) => ({
    label,
    count: distCounts.get(label) ?? 0,
  }));

  return {
    pending: objectionMetrics.pending,
    avgScoreGiven,
    critical: evaluationsInRange.filter((e) => isCriticalEvaluation(e, scoreThresholds)).length,
    reviewsInRange: evaluationsInRange.length,
    dailyData,
    distData,
    pendingQueue,
    profiles,
  };
}

export type QcPerformanceRow = {
  id: string;
  name: string;
  /** تعداد بررسی (ارزیابی‌های ثبت‌شده توسط QC) */
  evaluationsCount: number;
  /** تعداد اعتراض ثبت شده */
  objectionsCount: number;
  /** اعتراض با تگ بررسی سرپرست */
  discussedCount: number;
  /** تایید شده — جمعی */
  approvedCount: number;
  /** تایید شده — با تگ سرپرست */
  approvedDiscussedCount: number;
  /** تایید شده — بدون تگ سرپرست */
  approvedUndiscussedCount: number;
  /** رد شده — جمعی */
  rejectedCount: number;
  /** رد شده — با تگ سرپرست */
  rejectedDiscussedCount: number;
  /** رد شده — بدون تگ سرپرست */
  rejectedUndiscussedCount: number;
};

/** Manager-only: per-QC evaluations + objections in the selected date range. */
export async function buildQcPerformanceReport(
  startKey: string,
  endKey: string,
): Promise<{ rows: QcPerformanceRow[] }> {
  const { profiles, roles } = await loadUsersDirectory();
  const qcExpertIds = new Set(
    roles.filter((r) => r.role === "qc_expert").map((r) => String(r.user_id)),
  );
  const allTime = isAllTime(startKey, endKey);

  const evalParams: unknown[] = [];
  let evalWhere = "";
  if (!allTime) {
    evalWhere = " AND substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ?";
    evalParams.push(startKey, endKey);
  }
  const evalRows = await q<{ evaluator_id: string; cnt: number }>(
    `SELECT evaluator_id, COUNT(*) AS cnt
     FROM agent_evaluations
     WHERE 1=1${evalWhere}
     GROUP BY evaluator_id`,
    evalParams,
  );
  const evalMap = new Map(evalRows.map((r) => [String(r.evaluator_id), Number(r.cnt)]));

  const objParams: unknown[] = [];
  let objWhere = "";
  if (!allTime) {
    objWhere = " AND substr(eo.created_at, 1, 10) >= ? AND substr(eo.created_at, 1, 10) <= ?";
    objParams.push(startKey, endKey);
  }
  const objRows = await q<{
    evaluator_id: string;
    total: number;
    discussed: number;
    approved: number;
    approved_discussed: number;
    approved_undiscussed: number;
    rejected: number;
    rejected_discussed: number;
    rejected_undiscussed: number;
  }>(
    `SELECT ae.evaluator_id AS evaluator_id,
            COUNT(*) AS total,
            SUM(CASE WHEN eo.manager_discussed_with_agent = 1 THEN 1 ELSE 0 END) AS discussed,
            SUM(CASE WHEN eo.status = 'approved' THEN 1 ELSE 0 END) AS approved,
            SUM(CASE WHEN eo.status = 'approved' AND eo.manager_discussed_with_agent = 1 THEN 1 ELSE 0 END) AS approved_discussed,
            SUM(CASE WHEN eo.status = 'approved' AND eo.manager_discussed_with_agent = 0 THEN 1 ELSE 0 END) AS approved_undiscussed,
            SUM(CASE WHEN eo.status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
            SUM(CASE WHEN eo.status = 'rejected' AND eo.manager_discussed_with_agent = 1 THEN 1 ELSE 0 END) AS rejected_discussed,
            SUM(CASE WHEN eo.status = 'rejected' AND eo.manager_discussed_with_agent = 0 THEN 1 ELSE 0 END) AS rejected_undiscussed
     FROM evaluation_objections eo
     INNER JOIN agent_evaluations ae ON ae.id = eo.evaluation_id
     WHERE 1=1${objWhere}
     GROUP BY ae.evaluator_id`,
    objParams,
  );
  const objMap = new Map(
    objRows.map((r) => [
      String(r.evaluator_id),
      {
        total: Number(r.total),
        discussed: Number(r.discussed),
        approved: Number(r.approved),
        approvedDiscussed: Number(r.approved_discussed),
        approvedUndiscussed: Number(r.approved_undiscussed),
        rejected: Number(r.rejected),
        rejectedDiscussed: Number(r.rejected_discussed),
        rejectedUndiscussed: Number(r.rejected_undiscussed),
      },
    ]),
  );

  const rows: QcPerformanceRow[] = profiles
    .filter((p) => qcExpertIds.has(String(p.id)))
    .map((qc) => {
      const id = String(qc.id);
      const obj = objMap.get(id);
      return {
        id,
        name: String(qc.full_name ?? "—"),
        evaluationsCount: evalMap.get(id) ?? 0,
        objectionsCount: obj?.total ?? 0,
        discussedCount: obj?.discussed ?? 0,
        approvedCount: obj?.approved ?? 0,
        approvedDiscussedCount: obj?.approvedDiscussed ?? 0,
        approvedUndiscussedCount: obj?.approvedUndiscussed ?? 0,
        rejectedCount: obj?.rejected ?? 0,
        rejectedDiscussedCount: obj?.rejectedDiscussed ?? 0,
        rejectedUndiscussedCount: obj?.rejectedUndiscussed ?? 0,
      };
    })
    .sort(
      (a, b) =>
        b.evaluationsCount - a.evaluationsCount ||
        b.objectionsCount - a.objectionsCount ||
        a.name.localeCompare(b.name, "fa"),
    );

  return { rows };
}
