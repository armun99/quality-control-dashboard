import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { apiGet } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { useRequireRole } from "@/hooks/use-require-role";
import { useAuth, canSeeQcIdentity, isManagerLike } from "@/hooks/use-auth";
import { QC_IDENTITY_FALLBACK } from "@/lib/qc-identity";
import { useScoreThresholds } from "@/hooks/use-score-thresholds";
import { SearchableSelect } from "@/components/searchable-select";
import { SearchableMultiSelect } from "@/components/searchable-multi-select";
import { JalaliDateRangePicker } from "@/components/jalali-date-range-picker";
import { SectionCard, KpiCard } from "@/components/dashboard-ui";
import { MotionItem, MotionStagger } from "@/components/motion/primitives";
import { motionTransitionFast } from "@/lib/motion";
import { DataLoading, DataError, DataEmpty } from "@/components/data-state";
import { EvaluationExternalLink } from "@/components/evaluation-external-link";
import {
  Award,
  TrendingUp,
  Calendar,
  AlertTriangle,
  User,
  Tag,
  ChevronLeft,
  ChevronRight,
  Inbox,
  MessageSquareWarning,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";
import {
  toPersianDigits,
  formatJalaliDate,
  toLocalDateKey,
  getTodayLocalDateKey,
  getDateKeyFromValue,
  isDateKeyInRange,
  normalizeDateRangeKeys,
} from "@/lib/persian";
import { parseTags } from "@/lib/evaluation-tags";
import { EVAL_CATEGORIES } from "@/lib/eval-categories";
import {
  criticalEvaluationSurfaceClass,
  excellentEvaluationSurfaceClass,
  isCriticalEvaluation,
  isExcellentScore,
} from "@/lib/evaluation-score";
import { buildAgentEvaluationsQuery } from "@/lib/agent-evaluations-query";

export const Route = createFileRoute("/_app/agent-reports")({
  component: AgentReportsPageGuard,
});

function AgentReportsPageGuard() {
  const { allowed, loading } = useRequireRole(["manager", "supervisor", "qc_expert"]);
  if (loading || !allowed) return null;
  return <AgentReportsPage />;
}

const PAGE_SIZE = 15;
const MAX_COMPARE_CHART_AGENTS = 5;

type ViewMode = "all" | "today" | "7d" | "30d" | "custom";
type ChartViewMode = "aggregate" | "compare";

const COMPARE_CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-4)",
  "var(--chart-2)",
  "var(--chart-5)",
  "var(--chart-3)",
] as const;

const VIEW_MODE_OPTIONS: { value: ViewMode; label: string }[] = [
  { value: "all", label: "همه" },
  { value: "today", label: "امروز" },
  { value: "7d", label: "هفته اخیر" },
  { value: "30d", label: "ماه اخیر" },
  { value: "custom", label: "سفارشی" },
];

function dateKeyMinusDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - days);
  return toLocalDateKey(dt);
}

function weekStart(dateKey: string): string {
  const d = new Date(dateKey);
  if (Number.isNaN(d.getTime())) return dateKey;
  const day = d.getDay();
  const diffToSat = day === 6 ? 0 : day + 1;
  d.setDate(d.getDate() - diffToSat);
  return toLocalDateKey(d);
}

function monthStart(dateKey: string): string {
  const k = toLocalDateKey(dateKey);
  return `${k.slice(0, 7)}-01`;
}

type CaseFilter = "all" | "critical" | "excellent";

const CASE_FILTER_OPTIONS: {
  value: CaseFilter;
  label: string;
  optionClass: string;
  selectedClass: string;
}[] = [
  { value: "all", label: "همه موارد", optionClass: "", selectedClass: "text-foreground" },
  {
    value: "critical",
    label: "Critical cases · موارد بحرانی",
    optionClass: "text-destructive",
    selectedClass: "text-destructive",
  },
  {
    value: "excellent",
    label: "Excellent cases · موارد عالی",
    optionClass: "text-emerald-600 dark:text-emerald-400",
    selectedClass: "text-emerald-600 dark:text-emerald-400",
  },
];

type LeanObjection = {
  id: string;
  agent_id: string;
  evaluation_id: string;
  status: string;
  manager_discussed_with_agent: boolean;
  created_at: string;
};

function AgentReportsPage() {
  const { roles } = useAuth();
  /** Managers and supervisors share the full report (objections + score stats). */
  const showManagerReportStats = isManagerLike(roles);
  const scoreThresholds = useScoreThresholds();
  const reduceMotion = useReducedMotion();
  const todayKey = getTodayLocalDateKey();
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("30d");
  const [caseFilter, setCaseFilter] = useState<CaseFilter>("all");
  const [customFrom, setCustomFrom] = useState(() => dateKeyMinusDays(todayKey, 29));
  const [customTo, setCustomTo] = useState(() => todayKey);
  const [page, setPage] = useState(1);
  const [chartViewMode, setChartViewMode] = useState<ChartViewMode>("compare");

  const selectedAgentIdKey = [...selectedAgentIds].sort().join(",");

  const customRange = useMemo(
    () => normalizeDateRangeKeys(customFrom, customTo),
    [customFrom, customTo],
  );

  const selectedRange = useMemo(() => {
    if (viewMode === "all") return null;
    if (viewMode === "today") return { lo: todayKey, hi: todayKey };
    if (viewMode === "7d") return { lo: dateKeyMinusDays(todayKey, 6), hi: todayKey };
    if (viewMode === "30d") return { lo: dateKeyMinusDays(todayKey, 29), hi: todayKey };
    return customRange;
  }, [viewMode, todayKey, customRange]);

  // ── Agents list (picker) + all profiles (agent + QC name resolution) ───────
  const { data: agents = [] } = useApiQuery({
    queryKey: ["agents-list"],
    queryFn: () => apiGet<Array<Record<string, unknown>>>("/api/support-agents"),
  });
  const { data: profiles = [] } = useApiQuery({
    queryKey: ["profiles-list"],
    queryFn: () => apiGet<Array<Record<string, unknown>>>("/api/profiles"),
  });

  // ── Evaluations for selected agents (date-scoped on the server) ───────────
  const {
    data,
    isLoading: isLoadingEvaluations,
    isError: isEvaluationsError,
    refetch: refetchEvaluations,
  } = useApiQuery({
    queryKey: [
      "agent-evaluations",
      selectedAgentIdKey,
      viewMode,
      selectedRange?.lo ?? "all",
      selectedRange?.hi ?? "all",
    ],
    enabled: selectedAgentIds.length > 0,
    queryFn: async () => {
      const evaluationBatches = await Promise.all(
        selectedAgentIds.map((agentId) => {
          const evQs = buildAgentEvaluationsQuery({
            view: "report",
            agent_id: agentId,
            date_by: "conversation",
            ...(selectedRange
              ? { start: selectedRange.lo, end: selectedRange.hi }
              : { allTime: true, limit: 1500 }),
          });
          return apiGet<Array<Record<string, unknown>>>(`/api/agent-evaluations${evQs}`);
        }),
      );
      const seen = new Set<string>();
      const allEvaluations = evaluationBatches.flat().filter((row) => {
        const id = String(row.id);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      return { allEvaluations };
    },
  });

  const allEvaluations = useMemo(
    () =>
      Array.isArray(data?.allEvaluations)
        ? (data!.allEvaluations as Array<Record<string, unknown>>)
        : [],
    [data],
  );
  const profileMap = useMemo(
    () => new Map(profiles.map((p) => [String(p.id), String(p.full_name ?? "—")])),
    [profiles],
  );

  const selectedAgentSet = useMemo(() => new Set(selectedAgentIds), [selectedAgentIds]);
  const selectedAgents = useMemo(
    () => agents.filter((a) => selectedAgentSet.has(String(a.id))),
    [agents, selectedAgentSet],
  );
  const hasSelectedAgents = selectedAgentIds.length > 0;
  const isMultiAgent = selectedAgentIds.length > 1;
  const canCompareChart = selectedAgentIds.length >= 2;

  useEffect(() => {
    setChartViewMode(canCompareChart ? "compare" : "aggregate");
  }, [canCompareChart]);

  const compareChartAgents = useMemo(
    () => selectedAgents.slice(0, MAX_COMPARE_CHART_AGENTS),
    [selectedAgents],
  );
  const compareChartTruncated = selectedAgents.length > MAX_COMPARE_CHART_AGENTS;

  const selectionLabel = useMemo(() => {
    if (selectedAgents.length === 0) return "کارشناس";
    if (selectedAgents.length === 1) return String(selectedAgents[0].full_name ?? "کارشناس");
    return `${toPersianDigits(selectedAgents.length)} کارشناس انتخاب‌شده`;
  }, [selectedAgents]);

  // ── All evaluations for selected agents — newest first ────────────────────
  const agentEvaluations = useMemo(
    () =>
      allEvaluations
        .filter((r) => selectedAgentSet.has(String(r.agent_id)))
        .sort((a, b) => {
          const d = String(b.period_date ?? "").localeCompare(String(a.period_date ?? ""));
          return d !== 0 ? d : String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
        }),
    [allEvaluations, selectedAgentSet],
  );

  const filteredEvaluations = useMemo(() => {
    if (caseFilter === "critical") {
      return agentEvaluations.filter((r) => isCriticalEvaluation(r, scoreThresholds));
    }
    if (caseFilter === "excellent") {
      return agentEvaluations.filter((r) => isExcellentScore(Number(r.final_score), scoreThresholds));
    }
    return agentEvaluations;
  }, [agentEvaluations, caseFilter, scoreThresholds]);

  // Server already applies the date range; keep a light client pass for safety.
  const periodEvaluations = useMemo(() => {
    if (!selectedRange) return agentEvaluations;
    return agentEvaluations.filter((e) =>
      isDateKeyInRange(getDateKeyFromValue(e.period_date), selectedRange.lo, selectedRange.hi),
    );
  }, [agentEvaluations, selectedRange]);

  const evaluationsForView = useMemo(() => {
    if (caseFilter === "critical") {
      return periodEvaluations.filter((r) => isCriticalEvaluation(r, scoreThresholds));
    }
    if (caseFilter === "excellent") {
      return periodEvaluations.filter((r) => isExcellentScore(Number(r.final_score), scoreThresholds));
    }
    return periodEvaluations;
  }, [periodEvaluations, caseFilter, scoreThresholds]);

  const agentDateBounds = useMemo(() => {
    const keys = agentEvaluations
      .map((e) => getDateKeyFromValue(e.period_date))
      .filter(Boolean)
      .sort();
    if (keys.length === 0) return null;
    return { min: keys[0], max: keys[keys.length - 1] };
  }, [agentEvaluations]);

  const activeCaseOption =
    CASE_FILTER_OPTIONS.find((o) => o.value === caseFilter) ?? CASE_FILTER_OPTIONS[0];

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [viewMode, caseFilter, customFrom, customTo]);

  // ── Pagination source ─────────────────────────────────────────────────────
  const currentItems = evaluationsForView;
  const totalPages = Math.max(1, Math.ceil(currentItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = currentItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  // Group paged items by day for daily / custom view
  const pagedDayGroups = useMemo(() => {
    const map = new Map<string, typeof pagedItems>();
    pagedItems.forEach((r) => {
      const key = toLocalDateKey(String(r.period_date));
      const arr = map.get(key) ?? [];
      arr.push(r);
      map.set(key, arr);
    });
    return Array.from(map.entries()).sort(([a], [b]) => b.localeCompare(a));
  }, [pagedItems]);

  // ── Trend chart ───────────────────────────────────────────────────────────
  const rangeLabel = useMemo(() => {
    if (!selectedRange) return "";
    if (selectedRange.lo === selectedRange.hi) return formatJalaliDate(selectedRange.lo);
    return `${formatJalaliDate(selectedRange.lo)} تا ${formatJalaliDate(selectedRange.hi)}`;
  }, [selectedRange]);

  const trendSource = periodEvaluations;

  const trendData = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    trendSource.forEach((r) => {
      const dateKey = toLocalDateKey(String(r.period_date));
      const key = dateKey;
      const row = map.get(key) ?? { total: 0, count: 0 };
      row.total += Number(r.final_score);
      row.count += 1;
      map.set(key, row);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, row]) => ({
        label: formatJalaliDate(key, "MM/dd"),
        avg: Number((row.total / Math.max(row.count, 1)).toFixed(2)),
        count: row.count,
      }));
  }, [trendSource]);

  const compareTrend = useMemo(() => {
    if (!canCompareChart) return { data: [] as Record<string, string | number | null>[], series: [] };

    const compareIds = new Set(compareChartAgents.map((a) => String(a.id)));
    const series = compareChartAgents.map((a, index) => ({
      id: String(a.id),
      name: String(a.full_name ?? "کارشناس"),
      color: COMPARE_CHART_COLORS[index % COMPARE_CHART_COLORS.length],
    }));

    const dateMap = new Map<string, Map<string, { total: number; count: number }>>();
    periodEvaluations.forEach((r) => {
      const agentId = String(r.agent_id);
      if (!compareIds.has(agentId)) return;
      const dateKey = toLocalDateKey(String(r.period_date));
      const perAgent = dateMap.get(dateKey) ?? new Map();
      const row = perAgent.get(agentId) ?? { total: 0, count: 0 };
      row.total += Number(r.final_score);
      row.count += 1;
      perAgent.set(agentId, row);
      dateMap.set(dateKey, perAgent);
    });

    const data = Array.from(dateMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, perAgent]) => {
        const point: Record<string, string | number | null> = {
          label: formatJalaliDate(dateKey, "MM/dd"),
        };
        for (const s of series) {
          const row = perAgent.get(s.id);
          point[s.id] = row ? Number((row.total / row.count).toFixed(2)) : null;
        }
        return point;
      });

    return { data, series };
  }, [canCompareChart, compareChartAgents, periodEvaluations]);

  // ── Objections (managers + supervisors) ───────────────────────────────────
  const { data: objectionsRaw = [] } = useApiQuery({
    queryKey: [
      "agent-report-objections",
      selectedAgentIdKey,
      viewMode,
      selectedRange?.lo ?? "all",
      selectedRange?.hi ?? "all",
    ],
    enabled: showManagerReportStats && selectedAgentIds.length > 0,
    queryFn: async () => {
      const batches = await Promise.all(
        selectedAgentIds.map((agentId) =>
          apiGet<LeanObjection[]>(
            `/api/objections?agent_id=${encodeURIComponent(agentId)}&limit=500`,
          ),
        ),
      );
      const seen = new Set<string>();
      return batches.flat().filter((o) => {
        const id = String(o.id);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    },
  });

  const periodObjections = useMemo(() => {
    const list = Array.isArray(objectionsRaw) ? objectionsRaw : [];
    return list.filter((o) => {
      if (!selectedAgentSet.has(String(o.agent_id))) return false;
      if (!selectedRange) return true;
      return isDateKeyInRange(getDateKeyFromValue(o.created_at), selectedRange.lo, selectedRange.hi);
    });
  }, [objectionsRaw, selectedAgentSet, selectedRange]);

  // ── KPIs ──────────────────────────────────────────────────────────────────
  const totalAvg = agentEvaluations.length
    ? agentEvaluations.reduce((s, r) => s + Number(r.final_score), 0) / agentEvaluations.length
    : 0;
  const periodAvgScore = periodEvaluations.length
    ? periodEvaluations.reduce((s, r) => s + Number(r.final_score), 0) / periodEvaluations.length
    : null;
  const criticalCount = periodEvaluations.filter((r) =>
    isCriticalEvaluation(r, scoreThresholds),
  ).length;

  const periodEvalIdsKey = useMemo(
    () =>
      periodEvaluations
        .map((e) => String(e.id))
        .sort()
        .join(","),
    [periodEvaluations],
  );

  const { data: baselinePayload } = useApiQuery({
    queryKey: ["evaluation-baselines", periodEvalIdsKey],
    enabled: showManagerReportStats && periodEvaluations.length > 0,
    queryFn: async () => {
      const ids = periodEvalIdsKey.split(",").filter(Boolean);
      const chunkSize = 150;
      const merged: Record<string, number> = {};
      for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize);
        const part = await apiGet<{ baselines: Record<string, number> }>(
          `/api/evaluation-baselines?ids=${encodeURIComponent(chunk.join(","))}`,
        );
        Object.assign(merged, part.baselines ?? {});
      }
      return { baselines: merged };
    },
  });

  const periodObjectionStats = useMemo(() => {
    const total = periodObjections.length;
    const approved = periodObjections.filter((o) => o.status === "approved").length;
    const rejected = periodObjections.filter((o) => o.status === "rejected").length;
    const discussed = periodObjections.filter((o) => o.manager_discussed_with_agent).length;
    const approvedDiscussed = periodObjections.filter(
      (o) => o.status === "approved" && o.manager_discussed_with_agent,
    ).length;
    const approvedUndiscussed = periodObjections.filter(
      (o) => o.status === "approved" && !o.manager_discussed_with_agent,
    ).length;
    const rejectedDiscussed = periodObjections.filter(
      (o) => o.status === "rejected" && o.manager_discussed_with_agent,
    ).length;
    const rejectedUndiscussed = periodObjections.filter(
      (o) => o.status === "rejected" && !o.manager_discussed_with_agent,
    ).length;

    // Same evaluations: baseline (pre-objection) vs current final_score (post-objection edits).
    const baselines = baselinePayload?.baselines ?? {};
    let sumBefore = 0;
    let sumAfter = 0;
    for (const e of periodEvaluations) {
      const id = String(e.id);
      const after = Number(e.final_score);
      const before = baselines[id] != null ? Number(baselines[id]) : after;
      sumBefore += before;
      sumAfter += after;
    }
    const n = periodEvaluations.length;
    const avgWithout = n > 0 ? sumBefore / n : null;
    const avgWith = n > 0 ? sumAfter / n : null;

    return {
      total,
      approved,
      rejected,
      discussed,
      approvedDiscussed,
      approvedUndiscussed,
      rejectedDiscussed,
      rejectedUndiscussed,
      avgWithout,
      avgWith,
    };
  }, [periodObjections, periodEvaluations, baselinePayload]);

  // ── ReviewCard ────────────────────────────────────────────────────────────
  const ReviewCard = ({ r }: { r: Record<string, unknown> }) => {
    const score = Number(r.final_score);
    const critical = isCriticalEvaluation(r, scoreThresholds);
    const excellent = isExcellentScore(score, scoreThresholds);
    const scoreClass = critical
      ? "text-destructive"
      : excellent
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-primary";
    const agentName = profileMap.get(String(r.agent_id)) ?? "—";
    return (
      <div
        className={`rounded-xl border p-4 space-y-3 ${
          critical
            ? criticalEvaluationSurfaceClass()
            : excellent
              ? excellentEvaluationSurfaceClass()
              : "border-border bg-muted/20"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-2xl font-bold ${scoreClass}`}>
              {toPersianDigits(score.toFixed(1))}
            </span>
            <span className="text-xs text-muted-foreground">/ ۱۰</span>
            {critical && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                بحرانی
              </span>
            )}
            {isMultiAgent && (
              <span className="text-xs bg-muted px-2 py-0.5 rounded-full font-medium text-foreground">
                {agentName}
              </span>
            )}
            {r.chat_id != null && r.chat_id !== "" && (
              <span className="text-xs font-mono bg-muted px-2 py-0.5 rounded text-muted-foreground">
                #{String(r.chat_id)}
              </span>
            )}
            {r.chat_topic != null && r.chat_topic !== "" && (
              <span className="text-xs bg-primary/10 text-primary border border-primary/20 px-2 py-0.5 rounded-full font-medium">
                {String(r.chat_topic)}
              </span>
            )}
            <EvaluationExternalLink
              evaluationId={String(r.id)}
              chatId={r.chat_id != null ? String(r.chat_id) : null}
              contactChannel={r.contact_channel != null ? String(r.contact_channel) : null}
              variant="button"
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <User className="size-3.5" />
            <span>کارشناس QC:</span>
            <span className="font-semibold text-foreground">
              {canSeeQcIdentity(roles)
                ? (String(r.evaluator_name ?? "").trim() ||
                    profileMap.get(String(r.evaluator_id)) ||
                    "—")
                : QC_IDENTITY_FALLBACK}
            </span>
            <span className="mx-1">·</span>
            <span>{formatJalaliDate(toLocalDateKey(String(r.period_date)))}</span>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {EVAL_CATEGORIES.map((c) => (
            <div key={String(c.key)} className="rounded-lg bg-background p-2 text-center">
              <div className="text-[11px] text-muted-foreground">{c.label}</div>
              <div className="font-bold text-sm">
                {toPersianDigits(Number(r[c.key as keyof Record<string, unknown>]))}
              </div>
            </div>
          ))}
        </div>

        {(() => {
          const tags = parseTags(r.tags);
          return tags.length > 0 ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Tag className="size-3.5" />
                <span>تگ‌های ارزیابی</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-destructive/10 text-destructive border border-destructive/20"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          ) : null;
        })()}

        {(Boolean(r.notes) || Boolean(r.internal_notes)) && (
          <div className="space-y-1 rounded-lg bg-secondary/30 p-3 text-sm">
            {Boolean(r.notes) && (
              <div>
                <span className="font-semibold">یادداشت QC: </span>
                {String(r.notes)}
              </div>
            )}
            {Boolean(r.internal_notes) && (
              <div className="text-muted-foreground">
                <span className="font-semibold">یادداشت داخلی: </span>
                {String(r.internal_notes)}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // ── Pagination controls ────────────────────────────────────────────────────
  const PaginationBar = () => {
    if (totalPages <= 1) return null;
    const pageNumbers: (number | "…")[] = Array.from({ length: totalPages }, (_, i) => i + 1)
      .filter((n) => Math.abs(n - safePage) <= 2 || n === 1 || n === totalPages)
      .reduce<(number | "…")[]>((acc, n, idx, arr) => {
        if (idx > 0 && (arr[idx - 1] as number) < n - 1) acc.push("…");
        acc.push(n);
        return acc;
      }, []);

    return (
      <div className="flex items-center justify-between pt-4 border-t border-border">
        <span className="text-xs text-muted-foreground">
          صفحه {toPersianDigits(safePage)} از {toPersianDigits(totalPages)}
          {" · "}
          {toPersianDigits(currentItems.length)} مورد
        </span>
        <div className="flex items-center gap-1">
          <button
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded-lg border border-border disabled:opacity-30 hover:bg-muted transition-colors"
            aria-label="صفحه بعد"
          >
            <ChevronRight className="size-4" />
          </button>
          {pageNumbers.map((n, i) =>
            n === "…" ? (
              <span key={`e-${i}`} className="px-1 text-xs text-muted-foreground">
                …
              </span>
            ) : (
              <button
                key={n}
                onClick={() => setPage(n as number)}
                className={`min-w-[28px] h-7 text-xs rounded-lg border transition-colors ${
                  safePage === n
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border hover:bg-muted"
                }`}
              >
                {toPersianDigits(n as number)}
              </button>
            ),
          )}
          <button
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg border border-border disabled:opacity-30 hover:bg-muted transition-colors"
            aria-label="صفحه قبل"
          >
            <ChevronLeft className="size-4" />
          </button>
        </div>
      </div>
    );
  };

  // ──────────────────────────────────────────────────────────────────────────
  return (
    <MotionStagger className="space-y-6">
      <MotionItem>
        <h2 className="text-2xl font-bold mb-1">ارزیابی عملکرد کارشناسان پشتیبانی</h2>
      </MotionItem>

      {/* ── Filter bar ─────────────────────────────────────────────────────── */}
      <SectionCard title="انتخاب کارشناس و نمایش">
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-[220px]">
            <label className="block text-xs text-muted-foreground mb-1">کارشناسان پشتیبانی</label>
            <SearchableMultiSelect
              values={selectedAgentIds}
              onValuesChange={(ids) => {
                setSelectedAgentIds(ids);
                setPage(1);
              }}
              options={agents.map((a) => ({
                value: String(a.id),
                label: String(a.full_name),
              }))}
              placeholder="انتخاب کنید..."
              searchPlaceholder="جستجوی کارشناس..."
              triggerClassName="h-10"
            />
          </div>

          <div className="min-w-[160px]">
            <label className="block text-xs text-muted-foreground mb-1">نوع نمایش</label>
            <SearchableSelect
              value={viewMode}
              disabled={!hasSelectedAgents}
              onValueChange={(value) => {
                setViewMode(value as ViewMode);
                setPage(1);
              }}
              options={VIEW_MODE_OPTIONS}
              placeholder="نوع نمایش"
              searchable={false}
              triggerClassName="h-10"
            />
          </div>

          {viewMode === "custom" && hasSelectedAgents && (
            <div className="min-w-[220px] flex-1 sm:max-w-xs">
              <label className="block text-xs text-muted-foreground mb-1">بازه سفارشی</label>
              <JalaliDateRangePicker
                from={customFrom}
                to={customTo}
                onChange={(from, to) => {
                  setCustomFrom(from);
                  setCustomTo(to);
                  setPage(1);
                }}
                placeholder="از تاریخ — تا تاریخ"
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>
          )}

          <div className="min-w-[240px]">
            <label className="block text-xs text-muted-foreground mb-1">فیلتر امتیاز</label>
            <SearchableSelect
              value={caseFilter}
              disabled={!hasSelectedAgents}
              onValueChange={(value) => {
                setCaseFilter(value as CaseFilter);
                setPage(1);
              }}
              options={CASE_FILTER_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
                className: opt.optionClass,
              }))}
              placeholder="فیلتر امتیاز"
              triggerClassName={`h-10 ${activeCaseOption.selectedClass}`}
              searchable={false}
            />
          </div>
        </div>
      </SectionCard>

      {hasSelectedAgents && isLoadingEvaluations && (
        <SectionCard title="نتایج">
          <DataLoading message={`در حال بارگذاری ارزیابی‌های ${selectionLabel}...`} />
        </SectionCard>
      )}

      {hasSelectedAgents && !isLoadingEvaluations && isEvaluationsError && (
        <SectionCard title="نتایج">
          <DataError
            message="خطا در دریافت ارزیابی‌ها"
            hint="ارتباط با سرور برقرار نشد. لطفاً اتصال اینترنت یا وضعیت سرور را بررسی کنید."
            onRetry={() => refetchEvaluations()}
          />
        </SectionCard>
      )}

      {hasSelectedAgents &&
        !isLoadingEvaluations &&
        !isEvaluationsError &&
        agentEvaluations.length === 0 && (
          <SectionCard title="نتایج">
            <DataEmpty
              icon={<Inbox className="size-5 text-muted-foreground" />}
              message={`ارزیابی‌ای برای ${selectionLabel} ثبت نشده است`}
              hint="می‌توانید از طریق صفحه «ثبت ارزیابی» اولین ارزیابی را برای این کارشناسان ثبت کنید."
            />
          </SectionCard>
        )}

      {hasSelectedAgents &&
        !isLoadingEvaluations &&
        !isEvaluationsError &&
        agentEvaluations.length > 0 && (
          <>
            {/* ── KPIs ─────────────────────────────────────────────────────── */}
            <MotionStagger className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              {showManagerReportStats ? (
                <KpiCard
                  title="تعداد اعتراض‌های ثبت‌شده در بازه"
                  value={toPersianDigits(periodObjectionStats.total)}
                  hint={`تایید شده: ${toPersianDigits(periodObjectionStats.approved)} · کلیک برای مشاهده`}
                  icon={MessageSquareWarning}
                  accent="warning"
                  to="/objections-review"
                  search={
                    selectedAgentIds.length === 1
                      ? { agent: selectedAgentIds[0] }
                      : undefined
                  }
                />
              ) : (
                <KpiCard
                  title="میانگین کل امتیاز"
                  value={toPersianDigits(totalAvg.toFixed(1)) + " / ۱۰"}
                  icon={Award}
                  accent="primary"
                />
              )}
              <KpiCard
                title="میانگین امتیاز در بازه"
                value={
                  periodAvgScore !== null ? toPersianDigits(periodAvgScore.toFixed(1)) + " / ۱۰" : "—"
                }
                icon={TrendingUp}
                accent="mint"
              />
              <KpiCard
                title="تعداد ارزیابی‌ها در بازه"
                value={toPersianDigits(periodEvaluations.length)}
                icon={Calendar}
                accent="primary"
              />
              <KpiCard
                title={`موارد بحرانی (هر پارامتر < ${toPersianDigits(scoreThresholds.criticalBelow)})`}
                value={toPersianDigits(criticalCount)}
                icon={AlertTriangle}
                accent="danger"
              />
            </MotionStagger>

            {showManagerReportStats && (
              <SectionCard title="آمار اعتراض و نمره">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                  <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1">
                    <div className="text-muted-foreground">بررسی در بازه</div>
                    <div className="text-xl font-bold tabular-nums">
                      {toPersianDigits(periodEvaluations.length)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1">
                    <div className="text-muted-foreground">اعتراض ثبت‌شده</div>
                    <div className="text-xl font-bold tabular-nums">
                      {toPersianDigits(periodObjectionStats.total)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1">
                    <div className="text-muted-foreground">با تگ بررسی سرپرست</div>
                    <div className="text-xl font-bold tabular-nums">
                      {toPersianDigits(periodObjectionStats.discussed)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1">
                    <div className="text-muted-foreground">تایید شده</div>
                    <div className="text-xl font-bold tabular-nums">
                      {toPersianDigits(periodObjectionStats.approved)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      با تگ: {toPersianDigits(periodObjectionStats.approvedDiscussed)} · بدون تگ:{" "}
                      {toPersianDigits(periodObjectionStats.approvedUndiscussed)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1">
                    <div className="text-muted-foreground">رد شده</div>
                    <div className="text-xl font-bold tabular-nums">
                      {toPersianDigits(periodObjectionStats.rejected)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      با تگ: {toPersianDigits(periodObjectionStats.rejectedDiscussed)} · بدون تگ:{" "}
                      {toPersianDigits(periodObjectionStats.rejectedUndiscussed)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1">
                    <div className="text-muted-foreground">نمره در بازه</div>
                    <div className="text-sm space-y-1 mt-1">
                      <div>
                        بدون اعمال اعتراض:{" "}
                        <span className="font-bold tabular-nums">
                          {periodObjectionStats.avgWithout != null
                            ? `${toPersianDigits(periodObjectionStats.avgWithout.toFixed(1))} / ۱۰`
                            : "—"}
                        </span>
                      </div>
                      <div>
                        با اعمال اعتراض:{" "}
                        <span className="font-bold tabular-nums">
                          {periodObjectionStats.avgWith != null
                            ? `${toPersianDigits(periodObjectionStats.avgWith.toFixed(1))} / ۱۰`
                            : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </SectionCard>
            )}

            {/* ── Trend chart ──────────────────────────────────────────────── */}
            {trendData.length > 0 && (
              <SectionCard
                title={
                  isMultiAgent
                    ? chartViewMode === "compare"
                      ? "مقایسهٔ روند امتیاز کارشناسان"
                      : "روند میانگین امتیازات کارشناسان انتخاب‌شده"
                    : `روند امتیازات ${selectionLabel}`
                }
              >
                {canCompareChart && (
                  <div className="mb-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg border border-border bg-muted/40 p-1">
                        <button
                          type="button"
                          onClick={() => setChartViewMode("aggregate")}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                            chartViewMode === "aggregate"
                              ? "bg-background text-foreground shadow-sm"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          میانگین گروهی
                        </button>
                        <button
                          type="button"
                          onClick={() => setChartViewMode("compare")}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                            chartViewMode === "compare"
                              ? "bg-background text-foreground shadow-sm"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          مقایسهٔ جداگانه
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {chartViewMode === "aggregate"
                        ? "یک خط — میانگین امتیاز همهٔ کارشناسان انتخاب‌شده در هر روز. برای مقایسهٔ فردی، حالت «مقایسهٔ جداگانه» را فعال کنید."
                        : "هر رنگ نشان‌دهندهٔ میانگین امتیاز یک کارشناس است. خط بین روزهای دارای ارزیابی وصل می‌شود؛ روزهای بدون داده از نمودار حذف می‌شوند."}
                    </p>
                    {chartViewMode === "compare" && compareChartTruncated && (
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        برای خوانایی نمودار، فقط {toPersianDigits(MAX_COMPARE_CHART_AGENTS)} کارشناس
                        اول نمایش داده می‌شوند.
                      </p>
                    )}
                  </div>
                )}

                <div dir="ltr" className="w-full">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={chartViewMode}
                      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
                      transition={motionTransitionFast}
                    >
                  <ResponsiveContainer width="100%" height={chartViewMode === "compare" ? 300 : 240}>
                    {chartViewMode === "compare" && compareTrend.data.length > 0 ? (
                      <LineChart data={compareTrend.data}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        />
                        <YAxis
                          domain={[0, 10]}
                          tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                          orientation="left"
                        />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (!active || !payload?.length) return null;
                            return (
                              <div
                                className="rounded-xl border border-border bg-card p-3 text-sm shadow-lg min-w-[10rem]"
                                dir="rtl"
                              >
                                <p className="font-semibold mb-2 text-foreground">{label}</p>
                                <div className="space-y-1.5">
                                  {payload
                                    .filter((entry) => entry.value != null && entry.value !== "")
                                    .map((entry) => {
                                      const series = compareTrend.series.find(
                                        (s) => s.id === entry.dataKey,
                                      );
                                      return (
                                        <div
                                          key={String(entry.dataKey)}
                                          className="flex items-center justify-between gap-4"
                                        >
                                          <span className="flex items-center gap-2 text-muted-foreground">
                                            <span
                                              className="size-2.5 shrink-0 rounded-full"
                                              style={{ background: series?.color }}
                                            />
                                            <span className="truncate max-w-[8rem]">
                                              {series?.name}
                                            </span>
                                          </span>
                                          <span className="font-semibold tabular-nums">
                                            {toPersianDigits(Number(entry.value).toFixed(2))}
                                          </span>
                                        </div>
                                      );
                                    })}
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend
                          verticalAlign="bottom"
                          height={36}
                          formatter={(value) => {
                            const series = compareTrend.series.find((s) => s.id === value);
                            return (
                              <span style={{ color: "var(--foreground)", fontSize: 11 }}>
                                {series?.name ?? value}
                              </span>
                            );
                          }}
                        />
                        {compareTrend.series.map((s) => (
                          <Line
                            key={s.id}
                            type="monotone"
                            dataKey={s.id}
                            name={s.id}
                            stroke={s.color}
                            strokeWidth={2.5}
                            dot={false}
                            connectNulls
                          />
                        ))}
                      </LineChart>
                    ) : (
                      <LineChart data={trendData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        />
                        <YAxis
                          domain={[0, 10]}
                          tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                          orientation="left"
                        />
                        <Tooltip
                          formatter={(v: number, _n: string, p) => [
                            toPersianDigits(Number(v).toFixed(2)),
                            `میانگین (${toPersianDigits((p?.payload?.count ?? 0) as number)} بررسی)`,
                          ]}
                          contentStyle={{ borderRadius: 12, direction: "rtl" }}
                        />
                        <Line
                          type="monotone"
                          dataKey="avg"
                          stroke="var(--chart-1)"
                          strokeWidth={3}
                          dot={false}
                        />
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                    </motion.div>
                  </AnimatePresence>
                </div>
              </SectionCard>
            )}

            {/* ── LIST MODE (today / 7d / 30d / custom) ───────────────────── */}
            <SectionCard
              title={`ارزیابی‌ها — ${toPersianDigits(evaluationsForView.length)} مورد${
                selectedRange
                  ? selectedRange.lo === selectedRange.hi
                    ? ` · ${formatJalaliDate(selectedRange.lo)}`
                    : ` · ${formatJalaliDate(selectedRange.lo)} تا ${formatJalaliDate(selectedRange.hi)}`
                  : viewMode === "all"
                    ? " · همه"
                    : ""
              }${caseFilter !== "all" ? ` · ${activeCaseOption.label}` : ""}`}
            >
              <div className="space-y-6">
                {pagedDayGroups.length === 0 && (
                  <div className="py-10 text-center text-muted-foreground space-y-2">
                    <p>
                      {viewMode === "custom"
                        ? customRange
                          ? isMultiAgent
                            ? "در این بازهٔ زمانی ارزیابی‌ای برای کارشناسان انتخاب‌شده ثبت نشده است."
                            : "در این بازهٔ زمانی ارزیابی‌ای برای این کارشناس ثبت نشده است."
                          : "هر دو تاریخ «از» و «تا» را در تقویم انتخاب کنید."
                        : caseFilter === "critical"
                          ? isMultiAgent
                            ? "مورد بحرانی برای کارشناسان انتخاب‌شده یافت نشد"
                            : "مورد بحرانی برای این کارشناس یافت نشد"
                          : caseFilter === "excellent"
                            ? isMultiAgent
                              ? "مورد عالی برای کارشناسان انتخاب‌شده یافت نشد"
                              : "مورد عالی برای این کارشناس یافت نشد"
                            : "ارزیابی‌ای یافت نشد"}
                    </p>
                    {viewMode === "custom" && customRange && agentDateBounds && (
                      <p className="text-xs">
                        بازهٔ انتخاب‌شده: {formatJalaliDate(customRange.lo)}
                        {customRange.lo !== customRange.hi &&
                          ` تا ${formatJalaliDate(customRange.hi)}`}
                        {" · "}
                        ارزیابی‌های موجود{isMultiAgent ? "" : " این کارشناس"}: از{" "}
                        {formatJalaliDate(agentDateBounds.min)} تا {formatJalaliDate(agentDateBounds.max)}
                      </p>
                    )}
                  </div>
                )}
                {pagedDayGroups.map(([dayKey, dayItems]) => (
                  <div key={dayKey}>
                    <div className="flex items-center gap-2 mb-3">
                      <Calendar className="size-3.5 text-muted-foreground" />
                      <span className="text-sm font-semibold">{formatJalaliDate(dayKey)}</span>
                      <span className="text-xs text-muted-foreground">
                        {toPersianDigits(dayItems.length)} مورد · میانگین{" "}
                        {toPersianDigits(
                          Number(
                            (
                              dayItems.reduce((s, r) => s + Number(r.final_score), 0) /
                              dayItems.length
                            ).toFixed(1),
                          ),
                        )}
                      </span>
                    </div>
                    <div className="space-y-3 pr-4 border-r-2 border-border/50">
                      {dayItems.map((r) => (
                        <ReviewCard key={String(r.id)} r={r} />
                      ))}
                    </div>
                  </div>
                ))}
                <PaginationBar />
              </div>
            </SectionCard>
          </>
        )}
    </MotionStagger>
  );
}
