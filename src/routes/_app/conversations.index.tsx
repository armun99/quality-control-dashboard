import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { apiGet, apiPatch, apiDelete } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { useAuth, canSeeQcIdentity, isManagerLike } from "@/hooks/use-auth";
import { QC_IDENTITY_FALLBACK } from "@/lib/qc-identity";
import { useRequireRole } from "@/hooks/use-require-role";
import { useScoreThresholds } from "@/hooks/use-score-thresholds";
import { SearchableSelect, stringFilterOptions } from "@/components/searchable-select";
import { SectionCard, StatusBadge } from "@/components/dashboard-ui";
import { DataLoading, DataError, DataEmpty } from "@/components/data-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { JalaliDatePicker } from "@/components/jalali-date-picker";
import { JalaliDateRangePicker } from "@/components/jalali-date-range-picker";
import {
  Search,
  Pencil,
  Trash2,
  Save,
  X,
  ChevronRight,
  ChevronLeft,
  Tag,
  Eye,
  Inbox,
  MessageSquareWarning,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import {
  toPersianDigits,
  formatJalaliDate,
  getTodayLocalDateKey,
  getDateKeyFromValue,
  isDateKeyInRange,
} from "@/lib/persian";
import { EVALUATION_TAGS, parseTags } from "@/lib/evaluation-tags";
import { CHAT_TOPICS } from "@/lib/chat-topics";
import { EVALUATION_CHANNELS } from "@/lib/evaluation-channels";
import { EVAL_CATEGORIES, EVAL_SCORE_MAX, EVAL_SCORE_MIN, computeFinalScore } from "@/lib/eval-categories";
import {
  criticalEvaluationScoreClass,
  criticalEvaluationSurfaceClass,
  isCriticalEvaluation,
  isExcellentScore,
} from "@/lib/evaluation-score";
import {
  getDashboardDateRangeBounds,
  isDashboardAllTime,
  type DashboardDatePreset,
} from "@/lib/dashboard-date-range";
import {
  buildAgentEvaluationsQuery,
  dashboardPresetToEvalParams,
} from "@/lib/agent-evaluations-query";
import { invalidateEvaluationCaches } from "@/lib/invalidate-evaluation-caches";
import { evaluationMatchesRefSearch } from "@/lib/evaluation-ref";
import { EvaluationDbIdCell } from "@/components/evaluation-ref-ids";
import { EvaluationExternalLink } from "@/components/evaluation-external-link";
import { EvaluationRegisteredDate, evaluationRegisteredDateKey } from "@/components/evaluation-dates";
import {
  EVAL_CONVERSATION_DATE_LABEL,
  EVAL_REGISTERED_DATE_LABEL,
} from "@/lib/evaluation-date-labels";
import type { EvaluationObjection } from "@/lib/objections";

export const Route = createFileRoute("/_app/conversations/")({
  validateSearch: (search: Record<string, unknown>) => {
    const caseRaw = String(search.case ?? "");
    const presetRaw = String(search.preset ?? "");
    const dateByRaw = String(search.dateBy ?? "");
    const from =
      typeof search.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.from)
        ? search.from
        : undefined;
    const to =
      typeof search.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.to)
        ? search.to
        : undefined;
    return {
      case:
        caseRaw === "critical" || caseRaw === "excellent" || caseRaw === "all"
          ? (caseRaw as "critical" | "excellent" | "all")
          : undefined,
      preset:
        presetRaw === "all" ||
        presetRaw === "today" ||
        presetRaw === "7d" ||
        presetRaw === "30d" ||
        presetRaw === "custom"
          ? (presetRaw as "all" | "today" | "7d" | "30d" | "custom")
          : undefined,
      from,
      to,
      dateBy:
        dateByRaw === "registered" || dateByRaw === "conversation"
          ? (dateByRaw as "registered" | "conversation")
          : undefined,
      qc: typeof search.qc === "string" && search.qc.length > 0 ? search.qc : undefined,
      ref: typeof search.ref === "string" && search.ref.trim().length > 0 ? search.ref.trim() : undefined,
    };
  },
  component: EvaluationsManagementPageGuard,
});

function EvaluationsManagementPageGuard() {
  const { allowed, loading } = useRequireRole(["manager", "supervisor", "qc_expert"]);
  if (loading || !allowed) return null;
  return <EvaluationsManagementPage />;
}

type Evaluation = {
  id: string;
  agent_id: string;
  evaluator_id: string;
  evaluator_name?: string | null;
  period_type: string;
  period_date: string;
  tone: number | string | null;
  empathy_assurance: number | string | null;
  problem_solving: number | string | null;
  clarity: number | string | null;
  final_score: number;
  chat_id: string | null;
  chat_topic: string | null;
  contact_channel: string | null;
  tags: unknown;
  notes: string | null;
  internal_notes: string | null;
  created_at: string;
};

const PAGE_SIZE = 20;

type ScoreRangeFilter = "all" | "r0_4" | "r4_6" | "r6_8" | "r8_10";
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

const SCORE_RANGE_OPTIONS: {
  value: ScoreRangeFilter;
  label: string;
  optionClass: string;
  selectedClass: string;
}[] = [
  { value: "all", label: "همه امتیازها", optionClass: "", selectedClass: "text-foreground" },
  {
    value: "r0_4",
    label: `${toPersianDigits("0")} – ${toPersianDigits("4")}`,
    optionClass: "text-destructive",
    selectedClass: "text-destructive",
  },
  {
    value: "r4_6",
    label: `${toPersianDigits("4")} – ${toPersianDigits("6")}`,
    optionClass: "text-amber-600 dark:text-amber-400",
    selectedClass: "text-amber-600 dark:text-amber-400",
  },
  {
    value: "r6_8",
    label: `${toPersianDigits("6")} – ${toPersianDigits("8")}`,
    optionClass: "text-primary",
    selectedClass: "text-primary",
  },
  {
    value: "r8_10",
    label: `${toPersianDigits("8")} – ${toPersianDigits("10")}`,
    optionClass: "text-emerald-600 dark:text-emerald-400",
    selectedClass: "text-emerald-600 dark:text-emerald-400",
  },
];

function matchesScoreRange(score: number, range: ScoreRangeFilter): boolean {
  const s = Number(score);
  if (!Number.isFinite(s)) return false;
  if (range === "all") return true;
  if (range === "r0_4") return s >= 0 && s < 4;
  if (range === "r4_6") return s >= 4 && s < 6;
  if (range === "r6_8") return s >= 6 && s < 8;
  return s >= 8 && s <= 10;
}

/** Map UI score buckets to API score_min/score_max (inclusive; upper exclusive → .999). */
function scoreRangeToApiBounds(
  range: ScoreRangeFilter,
): { score_min?: number; score_max?: number } {
  if (range === "r0_4") return { score_min: 0, score_max: 3.999 };
  if (range === "r4_6") return { score_min: 4, score_max: 5.999 };
  if (range === "r6_8") return { score_min: 6, score_max: 7.999 };
  if (range === "r8_10") return { score_min: 8, score_max: 10 };
  return {};
}

function isRegisteredInDateRange(createdAt: string, dateFrom: string, dateTo: string): boolean {
  const d = evaluationRegisteredDateKey(createdAt);
  if (!d) return false;
  if (dateFrom && d < dateFrom) return false;
  if (dateTo && d > dateTo) return false;
  return true;
}

function formatDateRangeLabel(dateFrom: string, dateTo: string): string {
  if (dateFrom === dateTo) return formatJalaliDate(dateFrom);
  return `${formatJalaliDate(dateFrom)} – ${formatJalaliDate(dateTo)}`;
}

type ConversationDatePreset = "all" | "today" | "7d" | "30d" | "custom";

const CONVERSATION_DATE_PRESET_OPTIONS: { value: ConversationDatePreset; label: string }[] = [
  { value: "all", label: "همه" },
  { value: "today", label: "امروز" },
  { value: "7d", label: "هفته اخیر" },
  { value: "30d", label: "ماه اخیر" },
  { value: "custom", label: "سفارشی" },
];

function EvaluationsManagementPage() {
  const { roles, user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const scoreThresholds = useScoreThresholds();
  const routeSearch = Route.useSearch();
  const isManager = isManagerLike(roles);
  const showQcIdentity = canSeeQcIdentity(roles);
  const canDeleteEvaluation = (ev: Evaluation) =>
    isManager || ev.evaluator_id === user?.id;

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [chatIdSearch, setChatIdSearch] = useState(() => routeSearch.ref ?? "");
  const [agentFilter, setAgentFilter] = useState("all");

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);
  const [qcFilter, setQcFilter] = useState(() =>
    canSeeQcIdentity(roles) ? (routeSearch.qc ?? "all") : "all",
  );
  const [topicFilter, setTopicFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [datePreset, setDatePreset] = useState<ConversationDatePreset>(
    () => routeSearch.preset ?? "7d",
  );
  const [customDateFrom, setCustomDateFrom] = useState(
    () => routeSearch.from ?? getTodayLocalDateKey(),
  );
  const [customDateTo, setCustomDateTo] = useState(
    () => routeSearch.to ?? getTodayLocalDateKey(),
  );
  const [scoreRange, setScoreRange] = useState<ScoreRangeFilter>("all");
  const [caseFilter, setCaseFilter] = useState<CaseFilter>(
    () =>
      routeSearch.case === "critical" || routeSearch.case === "excellent"
        ? routeSearch.case
        : "all",
  );
  // Default to conversation date — uses indexed period_date (faster than created_at scans).
  const [dateBy, setDateBy] = useState<"registered" | "conversation">(
    () => routeSearch.dateBy ?? "conversation",
  );
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (routeSearch.case === "critical" || routeSearch.case === "excellent") {
      setCaseFilter(routeSearch.case);
    }
    if (routeSearch.preset) setDatePreset(routeSearch.preset);
    if (routeSearch.from) setCustomDateFrom(routeSearch.from);
    if (routeSearch.to) setCustomDateTo(routeSearch.to);
    if (routeSearch.dateBy) setDateBy(routeSearch.dateBy);
    if (routeSearch.qc && canSeeQcIdentity(roles)) setQcFilter(routeSearch.qc);
    if (routeSearch.ref) setChatIdSearch(routeSearch.ref);
    setPage(1);
  }, [
    routeSearch.case,
    routeSearch.preset,
    routeSearch.from,
    routeSearch.to,
    routeSearch.dateBy,
    routeSearch.qc,
    routeSearch.ref,
    roles,
  ]);

  const todayKey = getTodayLocalDateKey();

  const { startKey: dateFrom, endKey: dateTo } = useMemo(() => {
    const libPreset: DashboardDatePreset =
      datePreset === "all"
        ? "all"
        : datePreset === "today"
          ? "today"
          : datePreset === "7d"
            ? "7d"
            : datePreset === "30d"
              ? "30d"
              : "custom";
    return getDashboardDateRangeBounds(libPreset, customDateFrom, customDateTo);
  }, [datePreset, customDateFrom, customDateTo]);

  const datePresetSummary = useMemo(() => {
    if (datePreset === "custom") return formatDateRangeLabel(dateFrom, dateTo);
    if (datePreset === "all") return "همه";
    if (datePreset === "today") return "امروز";
    if (datePreset === "7d") return "هفته اخیر";
    return "ماه اخیر";
  }, [datePreset, dateFrom, dateTo]);
  const activeScoreOption =
    SCORE_RANGE_OPTIONS.find((o) => o.value === scoreRange) ?? SCORE_RANGE_OPTIONS[0];
  const activeCaseOption =
    CASE_FILTER_OPTIONS.find((o) => o.value === caseFilter) ?? CASE_FILTER_OPTIONS[0];

  const chatIdQuery = chatIdSearch.trim().toLowerCase();
  const chatIdFocusedSearch = chatIdQuery.length > 0;
  const agentNameQuery = debouncedSearch;
  const agentNameFocusedSearch = agentNameQuery.length > 0 && !chatIdFocusedSearch;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editScores, setEditScores] = useState<Record<string, number>>({});
  const [editNotes, setEditNotes] = useState("");
  const [editInternalNotes, setEditInternalNotes] = useState("");
  const [editPeriodType, setEditPeriodType] = useState("daily");
  const [editPeriodDate, setEditPeriodDate] = useState("");
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editChatId, setEditChatId] = useState("");
  const [editChatTopic, setEditChatTopic] = useState("");
  const [editContactChannel, setEditContactChannel] = useState("");
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [viewingEv, setViewingEv] = useState<Evaluation | null>(null);

  const { data, isLoading, isError, refetch } = useApiQuery({
    queryKey: [
      "evaluations-management",
      datePreset,
      dateFrom,
      dateTo,
      agentFilter,
      qcFilter,
      caseFilter,
      scoreRange,
      chatIdFocusedSearch ? chatIdQuery : "",
      agentNameFocusedSearch ? agentNameQuery : "",
      dateBy,
    ],
    queryFn: async () => {
      const focusedLookup = chatIdFocusedSearch || agentNameFocusedSearch;
      const listDateBy = focusedLookup ? "registered" : dateBy;
      const scoreBounds = scoreRangeToApiBounds(scoreRange);
      // Always request the list max — a silent 400-cap made week/month totals look identical.
      const LIST_FETCH_LIMIT = 5000;
      const evQs = buildAgentEvaluationsQuery({
        view: "list",
        ...(chatIdFocusedSearch
          ? {
              allTime: true,
              date_by: "registered",
              chat_id_contains: chatIdQuery,
              limit: LIST_FETCH_LIMIT,
            }
          : agentNameFocusedSearch
            ? {
                allTime: true,
                date_by: "registered",
                agent_name: agentNameQuery,
                limit: LIST_FETCH_LIMIT,
              }
            : {
                ...dashboardPresetToEvalParams(dateFrom, dateTo),
                date_by: listDateBy,
                limit: LIST_FETCH_LIMIT,
              }),
        agent_id: agentFilter !== "all" ? agentFilter : undefined,
        evaluator_id: qcFilter !== "all" ? qcFilter : undefined,
        case: caseFilter !== "all" ? caseFilter : undefined,
        ...scoreBounds,
      });
      const [evRows, profRows, agentRows] = await Promise.all([
        apiGet<Array<Record<string, unknown>>>(`/api/agent-evaluations${evQs}`),
        apiGet<Array<Record<string, unknown>>>("/api/profiles"),
        apiGet<Array<Record<string, unknown>>>("/api/support-agents"),
      ]);
      const evaluations = [...evRows].sort((a, b) =>
        String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")),
      ) as unknown as Evaluation[];
      const profiles = profRows as Array<{ id: string; full_name: string }>;
      const supportAgents = agentRows as Array<{ id: string; full_name: string }>;
      return { evaluations, profiles, supportAgents };
    },
  });

  const evaluations = data?.evaluations ?? [];
  const profiles = data?.profiles ?? [];
  const supportAgents = data?.supportAgents ?? [];

  const { data: objections = [] } = useApiQuery({
    queryKey: ["objections", "for-eval-edit", "pending-compact"],
    queryFn: () =>
      apiGet<EvaluationObjection[]>("/api/objections?status=pending&compact=1&limit=500"),
  });

  const pendingObjectionByEvalId = useMemo(() => {
    const map = new Map<string, EvaluationObjection>();
    for (const o of objections) {
      if (o.status === "pending" && !map.has(o.evaluation_id)) {
        map.set(o.evaluation_id, o);
      }
    }
    return map;
  }, [objections]);

  const qcIds = useMemo(() => [...new Set(evaluations.map((e) => e.evaluator_id))], [evaluations]);
  const profileMap = useMemo(() => {
    const map = new Map(profiles.map((p) => [p.id, p.full_name]));
    for (const a of supportAgents) {
      if (a.id && a.full_name) map.set(a.id, a.full_name);
    }
    return map;
  }, [profiles, supportAgents]);

  const agentFilterOptions = useMemo(() => {
    const sorted = [...supportAgents].sort((a, b) =>
      String(a.full_name ?? "").localeCompare(String(b.full_name ?? ""), "fa"),
    );
    return [
      { value: "all", label: "همه کارشناسان پشتیبانی" },
      ...sorted.map((a) => ({
        value: a.id,
        label: a.full_name || a.id,
      })),
    ];
  }, [supportAgents]);
  const qcFilterOptions = useMemo(
    () => [
      { value: "all", label: "همه کارشناسان QC" },
      ...qcIds.map((id) => ({ value: id, label: profileMap.get(id) ?? id })),
    ],
    [qcIds, profileMap],
  );
  const topicFilterOptions = useMemo(
    () => stringFilterOptions(CHAT_TOPICS, "all", "همه موضوعات"),
    [],
  );
  const channelFilterOptions = useMemo(
    () => stringFilterOptions(EVALUATION_CHANNELS, "all", "همه کانال‌های ارتباطی"),
    [],
  );
  const tagFilterOptions = useMemo(
    () => stringFilterOptions(EVALUATION_TAGS, "all", "همه تگ‌ها"),
    [],
  );

  const filtered = useMemo(() => {
    return evaluations.filter((e) => {
      if (agentFilter !== "all" && e.agent_id !== agentFilter) return false;
      if (qcFilter !== "all" && e.evaluator_id !== qcFilter) return false;
      if (topicFilter !== "all" && e.chat_topic !== topicFilter) return false;
      if (channelFilter !== "all" && e.contact_channel !== channelFilter) return false;
      if (tagFilter !== "all" && !parseTags(e.tags).includes(tagFilter)) return false;
      if (
        !chatIdFocusedSearch &&
        !agentNameFocusedSearch &&
        !isDashboardAllTime(dateFrom, dateTo)
      ) {
        if (dateBy === "conversation") {
          const periodKey = getDateKeyFromValue(e.period_date);
          if (!isDateKeyInRange(periodKey, dateFrom, dateTo)) return false;
        } else if (!isRegisteredInDateRange(String(e.created_at), dateFrom, dateTo)) {
          return false;
        }
      }
      if (chatIdFocusedSearch) {
        if (!evaluationMatchesRefSearch(e, chatIdQuery)) return false;
      }
      // Agent name is filtered server-side when agentNameFocusedSearch; keep a light
      // client pass for QC names / typing lag before debounce settles.
      if (search.trim() && !agentNameFocusedSearch) {
        const agentName = (profileMap.get(e.agent_id) ?? "").toLowerCase();
        const qcName = showQcIdentity
          ? (profileMap.get(e.evaluator_id) ?? "").toLowerCase()
          : "";
        const q = search.trim().toLowerCase();
        if (!agentName.includes(q) && !qcName.includes(q)) return false;
      }
      if (!matchesScoreRange(Number(e.final_score), scoreRange)) return false;
      if (caseFilter === "critical" && !isCriticalEvaluation(e as unknown as Record<string, unknown>, scoreThresholds)) {
        return false;
      }
      if (caseFilter === "excellent" && !isExcellentScore(Number(e.final_score), scoreThresholds)) {
        return false;
      }
      return true;
    });
  }, [
    evaluations,
    agentFilter,
    qcFilter,
    topicFilter,
    channelFilter,
    tagFilter,
    dateFrom,
    dateTo,
    chatIdFocusedSearch,
    chatIdQuery,
    agentNameFocusedSearch,
    search,
    scoreRange,
    caseFilter,
    scoreThresholds,
    dateBy,
    profileMap,
    showQcIdentity,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const isDefaultDateFilter = datePreset === "7d";

  const hasActiveFilters =
    Boolean(search) ||
    Boolean(chatIdSearch) ||
    agentFilter !== "all" ||
    qcFilter !== "all" ||
    topicFilter !== "all" ||
    channelFilter !== "all" ||
    tagFilter !== "all" ||
    !isDefaultDateFilter ||
    scoreRange !== "all" ||
    caseFilter !== "all";

  function resetFilters() {
    const today = getTodayLocalDateKey();
    setSearch("");
    setChatIdSearch("");
    setAgentFilter("all");
    setQcFilter("all");
    setTopicFilter("all");
    setChannelFilter("all");
    setTagFilter("all");
    setDatePreset("7d");
    setCustomDateFrom(today);
    setCustomDateTo(today);
    setScoreRange("all");
    setCaseFilter("all");
    setDateBy("conversation");
    setPage(1);
  }

  async function startEdit(ev: Evaluation) {
    setEditingId(ev.id);
    setEditScores({
      tone: ev.tone,
      empathy_assurance: ev.empathy_assurance,
      problem_solving: ev.problem_solving,
      clarity: ev.clarity,
    });
    setEditNotes(ev.notes ?? "");
    setEditInternalNotes(ev.internal_notes ?? "");
    setEditPeriodType(ev.period_type);
    setEditPeriodDate(ev.period_date.slice(0, 10));
    setEditTags(parseTags(ev.tags));
    setEditChatId(ev.chat_id ?? "");
    setEditChatTopic(ev.chat_topic ?? "");
    setEditContactChannel(ev.contact_channel ?? "");
    try {
      const full = await apiGet<Evaluation>(`/api/agent-evaluations/${ev.id}`);
      setEditNotes(full.notes ?? "");
      setEditInternalNotes(full.internal_notes ?? "");
      setEditTags(parseTags(full.tags));
    } catch {
      /* list row fields are enough to start editing scores */
    }
  }

  async function openView(ev: Evaluation) {
    setViewingEv(ev);
    try {
      const full = await apiGet<Evaluation>(`/api/agent-evaluations/${ev.id}`);
      setViewingEv(full);
    } catch {
      /* keep list row */
    }
  }

  function cancelEdit() {
    setEditingId(null);
  }

  const editFinalScore = computeFinalScore(editScores);

  const updateMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiPatch(`/api/agent-evaluations/${id}`, {
        period_type: editPeriodType,
        period_date: editPeriodDate,
        chat_id: editChatId.trim() || null,
        chat_topic: editChatTopic || null,
        contact_channel: editContactChannel || null,
        ...editScores,
        final_score: editFinalScore,
        tags: editTags,
        notes: editNotes || null,
        internal_notes: editInternalNotes || null,
      });
      return id;
    },
    onSuccess: (id) => {
      const hadPending = pendingObjectionByEvalId.has(id);
      setEditingId(null);
      invalidateEvaluationCaches(qc);
      void qc.invalidateQueries({ queryKey: ["objections"] });
      if (hadPending) {
        toast.success("ارزیابی به‌روز شد", {
          description: "می‌توانید در صفحه اعتراض‌ها پاسخ QC را ثبت کنید.",
          action: {
            label: "رفتن به اعتراض‌ها",
            onClick: () => {
              void navigate({ to: "/objections-review" });
            },
          },
        });
      } else {
        toast.success("ارزیابی ویرایش شد");
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "خطا در ویرایش"),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiDelete(`/api/agent-evaluations/${id}`);
    },
    onSuccess: () => {
      toast.success("ارزیابی حذف شد");
      setDeleteConfirmId(null);
      invalidateEvaluationCaches(qc);
    },
    onError: () => toast.error("خطا در حذف"),
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold mb-1">مدیریت ارزیابی‌ها</h2>
        <p className="text-sm text-muted-foreground">مشاهده، ویرایش و حذف ارزیابی‌های ثبت‌شده</p>
      </div>

      {/* Filters */}
      <SectionCard title="فیلترها">
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:w-44">
              <label className="block text-[11px] text-muted-foreground mb-1">نام کارشناس</label>
              <div className="relative">
                <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <input
              value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="جستجو..."
                  className="w-full h-9 pr-8 pl-7 rounded-md border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted text-muted-foreground"
                    aria-label="پاک کردن جستجو"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="min-w-[160px]">
              <label className="block text-[11px] text-muted-foreground mb-1">بازه امتیاز</label>
              <SearchableSelect
                value={scoreRange}
                onValueChange={(value) => {
                  setScoreRange(value as ScoreRangeFilter);
                  setPage(1);
                }}
                options={SCORE_RANGE_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                  className: opt.optionClass,
                }))}
                placeholder="بازه امتیاز"
                triggerClassName={activeScoreOption.selectedClass}
                searchable={false}
              />
            </div>

            <div className="min-w-[180px]">
              <label className="block text-[11px] text-muted-foreground mb-1">وضعیت ارزیابی</label>
              <SearchableSelect
                value={caseFilter}
                onValueChange={(value) => {
                  setCaseFilter(value as CaseFilter);
                  setPage(1);
                }}
                options={CASE_FILTER_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label:
                    opt.value === "critical"
                      ? `${opt.label} (< ${toPersianDigits(scoreThresholds.criticalBelow)})`
                      : opt.label,
                  className: opt.optionClass,
                }))}
                placeholder="وضعیت ارزیابی"
                triggerClassName={activeCaseOption.selectedClass}
                searchable={false}
              />
            </div>

            <div className="w-full min-w-[220px] flex-1 sm:max-w-xl space-y-2">
              <label
                className={`block text-[11px] mb-1 ${chatIdFocusedSearch || agentNameFocusedSearch ? "text-muted-foreground/70" : "text-muted-foreground"}`}
              >
                {dateBy === "registered"
                  ? EVAL_REGISTERED_DATE_LABEL
                  : EVAL_CONVERSATION_DATE_LABEL}
                {(chatIdFocusedSearch || agentNameFocusedSearch) && (
                  <span className="mr-1 text-[10px]">
                    {chatIdFocusedSearch
                      ? "(در جستجوی شناسه غیرفعال)"
                      : "(در جستجوی نام کارشناس غیرفعال)"}
                  </span>
                )}
              </label>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:flex-wrap">
                <div className="min-w-[160px] sm:w-44">
                  <SearchableSelect
                    value={dateBy}
                    onValueChange={(value) => {
                      setDateBy(value as "registered" | "conversation");
                      setPage(1);
                    }}
                    options={[
                      { value: "conversation", label: EVAL_CONVERSATION_DATE_LABEL },
                      { value: "registered", label: EVAL_REGISTERED_DATE_LABEL },
                    ]}
                    placeholder="نوع تاریخ"
                    searchable={false}
                    disabled={chatIdFocusedSearch || agentNameFocusedSearch}
                  />
                </div>
                <div className="min-w-[160px] sm:w-44">
                  <SearchableSelect
                    value={datePreset}
                    onValueChange={(value) => {
                      const next = value as ConversationDatePreset;
                      setDatePreset(next);
                      if (next === "custom") {
                        const today = getTodayLocalDateKey();
                        setCustomDateFrom((prev) => prev || today);
                        setCustomDateTo((prev) => prev || today);
                      }
                      setPage(1);
                    }}
                    options={CONVERSATION_DATE_PRESET_OPTIONS}
                    placeholder="بازه زمانی"
                    searchable={false}
                    disabled={chatIdFocusedSearch || agentNameFocusedSearch}
                  />
                </div>
                {datePreset !== "custom" && (
                  <p
                    className={`text-xs text-muted-foreground pb-1.5 sm:pb-0 ${chatIdFocusedSearch ? "opacity-60" : ""}`}
                  >
                    {datePresetSummary}
                  </p>
                )}
              </div>
              {datePreset === "custom" && (
                <div className="w-full max-w-sm">
                  <label className="block text-[11px] text-muted-foreground mb-1">
                    انتخاب بازه تاریخ (از — تا)
                  </label>
                  <JalaliDateRangePicker
                    from={customDateFrom}
                    to={customDateTo}
                    onChange={(f, t) => {
                      setCustomDateFrom(f);
                      setCustomDateTo(t);
                      setPage(1);
                    }}
                    placeholder="از تاریخ — تا تاریخ"
                    className={`w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring ${
                      chatIdFocusedSearch || agentNameFocusedSearch ? "opacity-60" : ""
                    }`}
                  />
                </div>
              )}
            </div>

            <div className="w-full sm:w-44">
              <label className="block text-[11px] text-muted-foreground mb-1">
                شناسه / کد ارزیابی
                {chatIdFocusedSearch && (
                  <span className="mr-1 text-[10px] text-primary">· همه تاریخ‌ها</span>
                )}
              </label>
              <div className="relative">
                <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                  value={chatIdSearch}
                  onChange={(e) => {
                    setChatIdSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="چت یا EV-…"
                  className="w-full h-9 pr-8 pl-7 rounded-md border border-input bg-background text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                  dir="ltr"
                />
                {chatIdSearch && (
                  <button
                    type="button"
                    onClick={() => setChatIdSearch("")}
                    className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted text-muted-foreground"
                    aria-label="پاک کردن"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-9 inline-flex items-center gap-1 px-2.5 rounded-md border border-border text-xs hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="size-3" />
                <span>پاک کردن</span>
              </button>
            )}
          </div>

          <div className="pt-2 border-t border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <SearchableSelect
              value={agentFilter}
              onValueChange={(value) => {
                setAgentFilter(value);
                setPage(1);
              }}
              options={agentFilterOptions}
              placeholder="همه کارشناسان پشتیبانی"
              searchPlaceholder="جستجوی کارشناس..."
            />
            {showQcIdentity && (
              <SearchableSelect
                value={qcFilter}
                onValueChange={(value) => {
                  setQcFilter(value);
                  setPage(1);
                }}
                options={qcFilterOptions}
                placeholder="همه کارشناسان QC"
                searchPlaceholder="جستجوی QC..."
              />
            )}
            <SearchableSelect
              value={topicFilter}
              onValueChange={(value) => {
                setTopicFilter(value);
                setPage(1);
              }}
              options={topicFilterOptions}
              placeholder="همه موضوعات"
              searchPlaceholder="جستجوی موضوع..."
            />
            <SearchableSelect
              value={channelFilter}
              onValueChange={(value) => {
                setChannelFilter(value);
                setPage(1);
              }}
              options={channelFilterOptions}
              placeholder="همه کانال‌ها"
              searchable={false}
            />
            <SearchableSelect
              value={tagFilter}
              onValueChange={(value) => {
                setTagFilter(value);
                setPage(1);
              }}
              options={tagFilterOptions}
              placeholder="همه تگ‌ها"
              searchPlaceholder="جستجوی تگ..."
            />
          </div>

          {(hasActiveFilters || evaluations.length >= 5000) && (
            <div className="flex items-center gap-2 text-xs flex-wrap">
              {hasActiveFilters && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-primary/5 border border-primary/20 text-primary font-medium">
                  {toPersianDigits(filtered.length)} از {toPersianDigits(evaluations.length)} ارزیابی
                </span>
              )}
              {evaluations.length >= 5000 && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300">
                  فقط {toPersianDigits(5000)} ردیف اول بارگذاری شده — بازه را کوچک‌تر کنید
                </span>
              )}
            </div>
          )}
        </div>
      </SectionCard>

      {/* Table */}
      <SectionCard title={`ارزیابی‌ها (${toPersianDigits(filtered.length)})`}>
        {isLoading ? (
          <DataLoading message="در حال بارگذاری ارزیابی‌ها..." />
        ) : isError ? (
          <DataError
            message="خطا در دریافت ارزیابی‌ها"
            hint="ارتباط با سرور برقرار نشد. لطفاً اتصال اینترنت یا وضعیت سرور را بررسی کنید."
            onRetry={() => refetch()}
          />
        ) : evaluations.length === 0 ? (
          <DataEmpty
            icon={<Inbox className="size-5 text-muted-foreground" />}
            message="هنوز ارزیابی‌ای ثبت نشده است"
            hint="از صفحه «ثبت ارزیابی» می‌توانید اولین ارزیابی را ثبت کنید."
          />
        ) : filtered.length === 0 ? (
          <DataEmpty
            icon={<Search className="size-5 text-muted-foreground" />}
            message={
              chatIdFocusedSearch
                ? "ارزیابی با این شناسه پیدا نشد"
                : "ارزیابی با این فیلترها پیدا نشد"
            }
            hint={
              chatIdFocusedSearch
                ? "شناسه را بررسی کنید یا فیلترهای دیگر (کارشناس، امتیاز، …) را پاک کنید."
                : "بازه تاریخ را گسترش دهید یا فیلترها را پاک کنید."
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-2 text-sm text-primary hover:underline"
                >
                  پاک کردن همه فیلترها
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
                  <tr className="text-right text-muted-foreground border-b border-border bg-muted/30">
                    <th className="py-3 px-3 font-medium text-right font-mono text-xs">کد ارزیابی</th>
                    <th className="py-3 px-3 font-medium">کارشناس پشتیبانی</th>
                    <th className="py-3 px-3 font-medium">کارشناس QC</th>
                    <th className="py-3 px-3 font-medium">{EVAL_CONVERSATION_DATE_LABEL}</th>
                    <th className="py-3 px-3 font-medium">{EVAL_REGISTERED_DATE_LABEL}</th>
                    <th className="py-3 px-3 font-medium">نوع دوره</th>
                    <th className="py-3 px-3 font-medium">امتیاز</th>
                    <th className="py-3 px-3 font-medium text-center">عملیات</th>
              </tr>
            </thead>
            <tbody>
                  {paginated.map((ev) => {
                    const critical = isCriticalEvaluation(ev as unknown as Record<string, unknown>, scoreThresholds);
                    const outsideRange =
                      chatIdFocusedSearch &&
                      !isRegisteredInDateRange(String(ev.created_at), dateFrom, dateTo);
                    return (
                      <>
                        <tr
                          key={ev.id}
                          className={`border-b transition-colors ${
                            critical
                              ? criticalEvaluationSurfaceClass()
                              : outsideRange
                                ? "border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10"
                                : "border-border/60 hover:bg-muted/30"
                          } ${editingId === ev.id && !critical ? "bg-muted/20" : ""}`}
                        >
                          <td className="py-3 px-3 text-right align-middle">
                            <EvaluationDbIdCell id={ev.id} compact />
                          </td>
                          <td className="py-3 px-3 font-medium">
                            {profileMap.get(ev.agent_id) ?? "—"}
                          </td>
                          <td className="py-3 px-3 text-muted-foreground">
                            {showQcIdentity
                              ? (ev.evaluator_name?.trim() ||
                                  profileMap.get(ev.evaluator_id) ||
                                  "—")
                              : QC_IDENTITY_FALLBACK}
                          </td>
                          <td className="py-3 px-3 text-muted-foreground">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{formatJalaliDate(ev.period_date)}</span>
                              {critical && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                                  بحرانی
                                </span>
                              )}
                            </div>
                            {ev.chat_id && (
                              <div className="text-[11px] font-mono text-muted-foreground/70 mt-0.5">
                                #{ev.chat_id}
                              </div>
                            )}
                            <div className="mt-1 flex flex-wrap gap-1">
                              {ev.contact_channel && (
                                <span className="text-[11px] bg-secondary text-secondary-foreground border border-border px-1.5 py-0.5 rounded-full font-medium">
                                  {ev.contact_channel}
                                </span>
                              )}
                              {ev.chat_topic && (
                                <span className="text-[11px] bg-primary/10 text-primary border border-primary/20 px-1.5 py-0.5 rounded-full font-medium">
                                  {ev.chat_topic}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-muted-foreground">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <EvaluationRegisteredDate createdAt={ev.created_at} />
                              {outsideRange && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/25">
                                  خارج از بازه
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <StatusBadge variant={ev.period_type === "daily" ? "info" : "muted"}>
                              {ev.period_type === "daily" ? "روزانه" : "هفتگی"}
                            </StatusBadge>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-col gap-1">
                              <div>
                                <span
                                  className={`font-bold ${
                                    critical ? criticalEvaluationScoreClass() : "text-primary"
                                  }`}
                                >
                                  {toPersianDigits(Number(ev.final_score).toFixed(1))}
                                </span>
                                <span className="text-xs text-muted-foreground"> / ۱۰</span>
                              </div>
                              {(() => {
                                const tags = parseTags(ev.tags);
                                return tags.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {tags.map((tag) => (
                                      <span
                                        key={tag}
                                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-destructive/10 text-destructive border border-destructive/20"
                                      >
                                        <Tag className="size-2.5" />
                                        {tag}
                                      </span>
                                    ))}
                                  </div>
                                ) : null;
                              })()}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center justify-center gap-2">
                              <EvaluationExternalLink
                                evaluationId={ev.id}
                                chatId={ev.chat_id}
                                contactChannel={ev.contact_channel}
                              />
                              <button
                                onClick={() => void openView(ev)}
                                className="p-1.5 rounded-md hover:bg-primary/10 text-muted-foreground hover:text-primary"
                                title="مشاهده جزئیات"
                              >
                                <Eye className="size-4" />
                              </button>
                              {editingId === ev.id ? (
                                <button
                                  onClick={cancelEdit}
                                  className="p-1.5 rounded-md hover:bg-muted text-muted-foreground"
                                  title="لغو"
                                >
                                  <X className="size-4" />
                                </button>
                              ) : (
                                <button
                                  onClick={() => startEdit(ev)}
                                  className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
                                  title="ویرایش"
                                >
                                  <Pencil className="size-4" />
                                </button>
                              )}
                              {canDeleteEvaluation(ev) &&
                                (deleteConfirmId === ev.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      onClick={() => deleteMutation.mutate(ev.id)}
                                      disabled={deleteMutation.isPending}
                                      className="px-2 py-1 rounded text-xs bg-red-500 text-white hover:bg-red-600 disabled:opacity-60"
                                    >
                                      تأیید حذف
                                    </button>
                                    <button
                                      onClick={() => setDeleteConfirmId(null)}
                                      className="px-2 py-1 rounded text-xs bg-muted hover:bg-muted/80"
                                    >
                                      انصراف
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setDeleteConfirmId(ev.id)}
                                    className="p-1.5 rounded-md hover:bg-red-50 text-muted-foreground hover:text-red-500"
                                    title="حذف"
                                  >
                                    <Trash2 className="size-4" />
                                  </button>
                                ))}
                            </div>
                          </td>
                        </tr>

                        {/* Inline edit row */}
                        {editingId === ev.id && (
                          <tr
                            key={`edit-${ev.id}`}
                            className={`border-b border-border ${critical ? "bg-destructive/[0.04]" : "bg-muted/10"}`}
                          >
                            <td colSpan={8} className="px-4 py-5">
                              <div className="space-y-4">
                                {pendingObjectionByEvalId.has(ev.id) && (
                                  <Alert className="border-amber-500/30 bg-amber-500/10 text-foreground">
                                    <MessageSquareWarning className="size-4 text-amber-700 dark:text-amber-400" />
                                    <AlertTitle className="text-sm">
                                      اعتراض باز روی این ارزیابی
                                    </AlertTitle>
                                    <AlertDescription className="text-xs text-muted-foreground leading-relaxed">
                                      می‌توانید امتیاز، تگ‌ها و یادداشت‌ها را آزادانه اصلاح کنید (حذف تگ‌ها هم مجاز
                                      است). پس از ذخیره، از صفحه{" "}
                                      <Link
                                        to="/objections-review"
                                        className="text-primary underline underline-offset-2"
                                      >
                                        اعتراض‌ها
                                      </Link>{" "}
                                      تصمیم نهایی QC را ثبت کنید.
                                    </AlertDescription>
                                  </Alert>
                                )}
                                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                                  <div>
                                    <label className="block text-xs font-medium mb-1">
                                      کانال ارتباطی
                                    </label>
                                    <SearchableSelect
                                      value={editContactChannel}
                                      onValueChange={setEditContactChannel}
                                      options={[
                                        { value: "", label: "انتخاب کنید..." },
                                        ...EVALUATION_CHANNELS.map((ch) => ({
                                          value: ch,
                                          label: ch,
                                        })),
                                      ]}
                                      placeholder="انتخاب کنید..."
                                      searchable={false}
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium mb-1">
                                      شناسه
                                    </label>
                                    <input
                                      type="text"
                                      value={editChatId}
                                      onChange={(e) => setEditChatId(e.target.value)}
                                      placeholder="شناسه"
                                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono"
                                      dir="ltr"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium mb-1">
                                      موضوع چت
                                    </label>
                                    <SearchableSelect
                                      value={editChatTopic}
                                      onValueChange={setEditChatTopic}
                                      options={[
                                        { value: "", label: "انتخاب موضوع..." },
                                        ...CHAT_TOPICS.map((t) => ({ value: t, label: t })),
                                      ]}
                                      placeholder="انتخاب موضوع..."
                                      searchPlaceholder="جستجوی موضوع..."
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium mb-1">
                                      نوع دوره
                                    </label>
                                    <SearchableSelect
                                      value={editPeriodType}
                                      onValueChange={setEditPeriodType}
                                      options={[
                                        { value: "daily", label: "روزانه" },
                                        { value: "weekly", label: "هفتگی" },
                                      ]}
                                      placeholder="نوع دوره"
                                      searchable={false}
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium mb-1">{EVAL_CONVERSATION_DATE_LABEL}</label>
                                    <JalaliDatePicker
                                      value={editPeriodDate}
                                      onChange={setEditPeriodDate}
                                      className="w-full h-9 rounded-lg border border-input bg-background px-3 text-sm"
                                    />
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                  {EVAL_CATEGORIES.map((cat) => (
                                    <div key={cat.key}>
                                      <div className="flex justify-between text-xs mb-1">
                                        <span className="text-muted-foreground">{cat.label}</span>
                                        <span className="font-bold text-primary">
                                          {toPersianDigits(editScores[cat.key])}
                                        </span>
                                      </div>
                                      <input
                                        type="range"
                                        min={EVAL_SCORE_MIN}
                                        max={EVAL_SCORE_MAX}
                                        value={editScores[cat.key]}
                                        onChange={(e) =>
                                          setEditScores({
                                            ...editScores,
                                            [cat.key]: Number(e.target.value),
                                          })
                                        }
                                        className="w-full accent-primary"
                                      />
                                    </div>
                                  ))}
                                </div>
                                <div>
                                  <label className="flex items-center gap-1.5 text-xs font-medium mb-1">
                                    <Tag className="size-3.5" /> تگ‌های ارزیابی
                                  </label>
                                  <p className="text-[11px] text-muted-foreground mb-2 flex items-center gap-1">
                                    <Info className="size-3 shrink-0" />
                                    برای حذف تگ، دوباره روی همان تگ کلیک کنید.
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {EVALUATION_TAGS.map((tag) => {
                                      const active = editTags.includes(tag);
                return (
                                        <button
                                          key={tag}
                                          type="button"
                                          onClick={() =>
                                            setEditTags((prev) =>
                                              prev.includes(tag)
                                                ? prev.filter((t) => t !== tag)
                                                : [...prev, tag],
                                            )
                                          }
                                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                                            active
                                              ? "bg-destructive/10 border-destructive text-destructive"
                                              : "bg-muted border-transparent text-muted-foreground hover:border-muted-foreground/40"
                                          }`}
                                        >
                                          {tag}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-xs font-medium mb-1">
                                      یادداشت (قابل مشاهده)
                                    </label>
                                    <textarea
                                      value={editNotes}
                                      onChange={(e) => setEditNotes(e.target.value)}
                                      rows={2}
                                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium mb-1">
                                      یادداشت داخلی
                                    </label>
                                    <textarea
                                      value={editInternalNotes}
                                      onChange={(e) => setEditInternalNotes(e.target.value)}
                                      rows={2}
                                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center gap-3">
                                  <button
                                    onClick={() => updateMutation.mutate(ev.id)}
                                    disabled={updateMutation.isPending}
                                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium disabled:opacity-60"
                                  >
                                    <Save className="size-4" />
                                    ذخیره تغییرات
                                  </button>
                                  <div className="text-sm text-muted-foreground">
                                    امتیاز نهایی:{" "}
                                    <span className="font-bold text-primary">
                                      {toPersianDigits(editFinalScore.toFixed(2))}
                                    </span>
                                  </div>
                                  <button
                                    onClick={cancelEdit}
                                    className="text-sm text-muted-foreground hover:text-foreground"
                                  >
                                    لغو
                                  </button>
                                </div>
                              </div>
                            </td>
                  </tr>
                        )}
                      </>
                );
              })}
                  {paginated.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-16 text-center text-muted-foreground">
                        ارزیابی‌ای یافت نشد
                      </td>
                    </tr>
              )}
            </tbody>
          </table>
        </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-4 pt-4 border-t border-border/60">
                <span className="text-xs text-muted-foreground">
                  صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)} ·{" "}
                  {toPersianDigits(filtered.length)} مورد
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="p-1.5 rounded-md border border-border hover:bg-muted disabled:opacity-40"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                  {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                    const p = totalPages <= 5 ? i + 1 : page <= 3 ? i + 1 : page + i - 2;
                    if (p < 1 || p > totalPages) return null;
                    return (
                      <button
                        key={p}
                        onClick={() => setPage(p)}
                        className={`min-w-[32px] h-8 rounded-md border text-xs font-medium ${
                          p === page
                            ? "bg-primary text-primary-foreground border-primary"
                            : "border-border hover:bg-muted"
                        }`}
                      >
                        {toPersianDigits(p)}
                      </button>
                    );
                  })}
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="p-1.5 rounded-md border border-border hover:bg-muted disabled:opacity-40"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </SectionCard>

      {/* ── Detail modal (portaled — header is z-20 above main) ── */}
      {viewingEv &&
        createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setViewingEv(null)}
        >
          <div
            className="bg-background rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div>
                <h3 className="text-lg font-bold">جزئیات ارزیابی</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {profileMap.get(viewingEv.agent_id) ?? "—"} ·{" "}
                  {formatJalaliDate(viewingEv.period_date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEv(null)}
                aria-label="بستن"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border/70 bg-muted/80 text-muted-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" strokeWidth={2.25} aria-hidden />
              </button>
            </div>

            <div className="px-6 py-5 space-y-5">
              {/* Info row */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-muted/40 p-3">
                  <div className="text-[11px] text-muted-foreground mb-0.5">کارشناس پشتیبانی</div>
                  <div className="text-sm font-semibold">
                    {profileMap.get(viewingEv.agent_id) ?? "—"}
                  </div>
                </div>
                <div className="rounded-xl bg-muted/40 p-3">
                  <div className="text-[11px] text-muted-foreground mb-0.5">کارشناس QC</div>
                  <div className="text-sm font-semibold">
                    {showQcIdentity
                      ? (viewingEv.evaluator_name?.trim() ||
                          profileMap.get(viewingEv.evaluator_id) ||
                          "—")
                      : QC_IDENTITY_FALLBACK}
                  </div>
                </div>
                <div
                  className={`rounded-xl p-3 text-center ${
                    isCriticalEvaluation(
                      viewingEv as unknown as Record<string, unknown>,
                      scoreThresholds,
                    )
                      ? criticalEvaluationSurfaceClass()
                      : "bg-primary/10"
                  }`}
                >
                  <div className="text-[11px] text-muted-foreground mb-0.5 flex items-center justify-center gap-1.5">
                    امتیاز نهایی
                    {isCriticalEvaluation(
                      viewingEv as unknown as Record<string, unknown>,
                      scoreThresholds,
                    ) && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                        بحرانی
                      </span>
                    )}
                  </div>
                  <div
                    className={`text-2xl font-bold ${
                      isCriticalEvaluation(
                        viewingEv as unknown as Record<string, unknown>,
                        scoreThresholds,
                      )
                        ? criticalEvaluationScoreClass()
                        : "text-primary"
                    }`}
                  >
                    {toPersianDigits(Number(viewingEv.final_score).toFixed(1))}
                    <span className="text-xs text-muted-foreground font-normal"> / ۱۰</span>
                  </div>
                </div>
                <div className="rounded-xl bg-muted/40 p-3">
                  <div className="text-[11px] text-muted-foreground mb-0.5">{EVAL_CONVERSATION_DATE_LABEL}</div>
                  <div className="text-sm font-semibold">
                    {formatJalaliDate(viewingEv.period_date)}
                  </div>
                </div>
                <div className="rounded-xl bg-muted/40 p-3">
                  <div className="text-[11px] text-muted-foreground mb-0.5">{EVAL_REGISTERED_DATE_LABEL}</div>
                  <div className="text-sm font-semibold">
                    <EvaluationRegisteredDate createdAt={viewingEv.created_at} />
                  </div>
                </div>
              </div>

              {/* شناسه‌ها */}
              <div className="flex flex-wrap gap-3">
                <div className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm">
                  <span className="text-muted-foreground text-xs">کد ارزیابی:</span>
                  <EvaluationDbIdCell id={viewingEv.id} />
                </div>
                {viewingEv.chat_id && (
                  <>
                    <div className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm">
                      <span className="text-muted-foreground text-xs">شناسه چت:</span>
                      <span className="font-mono font-medium">#{viewingEv.chat_id}</span>
                    </div>
                    <EvaluationExternalLink
                      evaluationId={viewingEv.id}
                      chatId={viewingEv.chat_id}
                      contactChannel={viewingEv.contact_channel}
                      variant="button"
                    />
                  </>
                )}
                {viewingEv.contact_channel && (
                  <div className="flex items-center gap-2 rounded-lg bg-secondary/80 px-3 py-2 text-sm">
                    <span className="text-muted-foreground text-xs">کانال ارتباطی:</span>
                    <span className="font-medium">{viewingEv.contact_channel}</span>
                  </div>
                )}
                {viewingEv.chat_topic && (
                  <div className="flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm">
                    <span className="text-muted-foreground text-xs">موضوع:</span>
                    <span className="font-medium text-primary">{viewingEv.chat_topic}</span>
                  </div>
                )}
              </div>

              {/* Score breakdown */}
              <div>
                <h4 className="text-sm font-semibold mb-3">امتیاز هر معیار</h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  {EVAL_CATEGORIES.map((cat) => {
                    const score = Number(viewingEv[cat.key as keyof Evaluation]);
                    const pct = (score / 10) * 100;
                    const paramCritical = score < scoreThresholds.criticalBelow;
                    return (
                      <div
                        key={cat.key}
                        className={`rounded-xl p-3 text-center ${
                          paramCritical
                            ? criticalEvaluationSurfaceClass()
                            : "bg-muted/40"
                        }`}
                      >
                        <div className="text-[11px] text-muted-foreground mb-1">{cat.label}</div>
                        <div
                          className={`text-xl font-bold ${
                            paramCritical ? criticalEvaluationScoreClass() : "text-foreground"
                          }`}
                        >
                          {toPersianDigits(score)}
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              paramCritical ? "bg-destructive" : "bg-primary"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tags */}
              {(() => {
                const tags = parseTags(viewingEv.tags);
                return tags.length > 0 ? (
                  <div>
                    <h4 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
                      <Tag className="size-3.5" /> تگ‌های ارزیابی
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-destructive/10 text-destructive border border-destructive/20"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null;
              })()}

              {/* Notes */}
              {(viewingEv.notes || viewingEv.internal_notes) && (
                <div className="space-y-2">
                  {viewingEv.notes && (
                    <div className="rounded-xl bg-secondary/40 p-4 text-sm">
                      <div className="text-xs font-semibold text-muted-foreground mb-1">
                        بازخورد برای کارشناس
                      </div>
                      <div>{viewingEv.notes}</div>
                    </div>
                  )}
                  {viewingEv.internal_notes && (
                    <div className="rounded-xl bg-muted/40 p-4 text-sm">
                      <div className="text-xs font-semibold text-muted-foreground mb-1">
                        یادداشت داخلی (QC / مدیر)
                      </div>
                      <div className="text-muted-foreground">{viewingEv.internal_notes}</div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-border flex justify-end">
              <button
                onClick={() => setViewingEv(null)}
                className="px-5 py-2 rounded-lg bg-muted hover:bg-muted/80 text-sm font-medium"
              >
                بستن
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
