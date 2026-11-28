import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useMemo } from "react";
import { createPortal } from "react-dom";

import { apiGet } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { useAuth } from "@/hooks/use-auth";
import { SectionCard } from "@/components/dashboard-ui";
import { DataLoading, DataError, DataEmpty } from "@/components/data-state";
import { JalaliDateRangePicker } from "@/components/jalali-date-range-picker";
import { SearchableSelect } from "@/components/searchable-select";
import { Button } from "@/components/ui/button";
import {
  ChevronRight,
  ChevronLeft,
  Tag,
  Eye,
  X,
  Inbox,
  Search,
  MessageSquareWarning,
} from "lucide-react";
import {
  toPersianDigits,
  formatJalaliDate,
  getTodayLocalDateKey,
  toLocalDateKey,
} from "@/lib/persian";
import { parseTags } from "@/lib/evaluation-tags";
import { EVAL_CATEGORIES } from "@/lib/eval-categories";
import {
  matchesScoreRange,
  SCORE_RANGE_OPTIONS,
  type ScoreRangeFilter,
} from "@/lib/score-range-filter";
import { buildAgentEvaluationsQuery } from "@/lib/agent-evaluations-query";
import { evaluationMatchesRefSearch, formatEvaluationDbId } from "@/lib/evaluation-ref";
import { EvaluationDbIdCell } from "@/components/evaluation-ref-ids";
import { EvaluationExternalLink } from "@/components/evaluation-external-link";
import { EvaluationRegisteredDate } from "@/components/evaluation-dates";
import {
  EVAL_CONVERSATION_DATE_LABEL,
  EVAL_REGISTERED_DATE_LABEL,
} from "@/lib/evaluation-date-labels";
import { useScoreThresholds } from "@/hooks/use-score-thresholds";
import {
  criticalEvaluationRowClass,
  criticalEvaluationScoreClass,
  criticalEvaluationSurfaceClass,
  isCriticalEvaluation,
  isExcellentScore,
} from "@/lib/evaluation-score";

export const Route = createFileRoute("/_app/my-evaluations")({
  component: MyEvaluationsPage,
});

type Evaluation = {
  id: string;
  chat_id: string | null;
  chat_topic: string | null;
  contact_channel: string | null;
  period_date: string;
  created_at: string;
  tone: number;
  empathy_assurance: number;
  problem_solving: number;
  clarity: number;
  final_score: number;
  tags: unknown;
  notes: string | null;
  internal_notes: string | null;
  has_notes?: number | boolean;
};

const PAGE_SIZE = 20;

type DateFilterPreset = "all" | "7d" | "30d" | "90d" | "custom";

const DATE_FILTER_OPTIONS: { value: DateFilterPreset; label: string }[] = [
  { value: "all", label: "همه" },
  { value: "7d", label: "۷ روز اخیر" },
  { value: "30d", label: "۳۰ روز اخیر" },
  { value: "90d", label: "۹۰ روز اخیر" },
  { value: "custom", label: "سفارشی" },
];

function dateKeyMinusDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - days);
  return toLocalDateKey(dt);
}

function hasAgentFeedback(
  notes: string | null | undefined,
  hasNotesFlag?: unknown,
): boolean {
  if (hasNotesFlag === 1 || hasNotesFlag === true || hasNotesFlag === "1") return true;
  return typeof notes === "string" && notes.trim().length > 0;
}

function FeedbackBadge({
  notes,
  hasNotes,
}: {
  notes: string | null | undefined;
  hasNotes?: unknown;
}) {
  return hasAgentFeedback(notes, hasNotes) ? (
    <span className="inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
      دارد
    </span>
  ) : (
    <span className="text-[11px] text-muted-foreground">ندارد</span>
  );
}

function MyEvaluationsPage() {
  const { user } = useAuth();
  const scoreThresholds = useScoreThresholds();
  const todayKey = getTodayLocalDateKey();
  const [datePreset, setDatePreset] = useState<DateFilterPreset>("30d");
  const [rangeStart, setRangeStart] = useState(() => dateKeyMinusDays(todayKey, 29));
  const [rangeEnd, setRangeEnd] = useState(() => todayKey);
  const [scoreRange, setScoreRange] = useState<ScoreRangeFilter>("all");
  const [refSearch, setRefSearch] = useState("");
  const [viewingEv, setViewingEv] = useState<Evaluation | null>(null);
  const [page, setPage] = useState(1);

  const activeScoreOption =
    SCORE_RANGE_OPTIONS.find((o) => o.value === scoreRange) ?? SCORE_RANGE_OPTIONS[0];

  const evalApiSlice = useMemo(() => {
    if (datePreset === "all") {
      return { view: "list" as const, allTime: true as const, limit: 1500 };
    }
    const today = getTodayLocalDateKey();
    let lo: string;
    let hi: string;

    if (datePreset === "7d") {
      hi = today;
      lo = dateKeyMinusDays(today, 6);
    } else if (datePreset === "30d") {
      hi = today;
      lo = dateKeyMinusDays(today, 29);
    } else if (datePreset === "90d") {
      hi = today;
      lo = dateKeyMinusDays(today, 89);
    } else {
      const a = rangeStart.slice(0, 10);
      const b = rangeEnd.slice(0, 10);
      if (!a || !b) return { view: "list" as const, allTime: true as const, limit: 1500 };
      lo = a <= b ? a : b;
      hi = a <= b ? b : a;
    }
    return { view: "list" as const, start: lo, end: hi };
  }, [datePreset, rangeStart, rangeEnd]);

  const agentEvalQs = useMemo(
    () => buildAgentEvaluationsQuery(evalApiSlice),
    [evalApiSlice],
  );

  // Close modal on Escape
  useEffect(() => {
    if (!viewingEv) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setViewingEv(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewingEv]);

  const { data, isLoading, isError, refetch } = useApiQuery({
    queryKey: ["my-evaluations", user?.id, datePreset, rangeStart, rangeEnd],
    enabled: !!user,
    queryFn: async () => {
      const evRows = await apiGet<Array<Record<string, unknown>>>(
        `/api/agent-evaluations${agentEvalQs}`,
      );
      return evRows.sort((a, b) =>
        String(b.period_date ?? "").localeCompare(String(a.period_date ?? "")),
      ) as unknown as Evaluation[];
    },
  });

  const evaluations = data ?? [];

  const filtered = useMemo(() => {
    let rows = evaluations;
    if (scoreRange !== "all") {
      rows = rows.filter((e) => matchesScoreRange(Number(e.final_score), scoreRange));
    }
    if (refSearch.trim()) {
      rows = rows.filter((e) => evaluationMatchesRefSearch(e, refSearch));
    }
    return rows;
  }, [evaluations, scoreRange, refSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const scoreColor = (ev: Evaluation) => {
    if (isCriticalEvaluation(ev as unknown as Record<string, unknown>, scoreThresholds)) {
      return criticalEvaluationScoreClass();
    }
    if (isExcellentScore(Number(ev.final_score), scoreThresholds)) {
      return "text-emerald-600 dark:text-emerald-400";
    }
    return "text-primary";
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold mb-1">ارزیابی‌های من</h2>
        <p className="text-sm text-muted-foreground">تاریخچه ارزیابی‌های ثبت‌شده برای شما</p>
      </div>

      <div className="rounded-lg border border-border bg-card px-3 py-3 sm:px-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 flex-1 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="eval-date-preset"
                className="text-xs font-medium text-muted-foreground"
              >
                بازه زمانی
              </label>
              <SearchableSelect
                id="eval-date-preset"
                value={datePreset}
                onValueChange={(value) => {
                  const next = value as DateFilterPreset;
                  setDatePreset(next);
                  setPage(1);
                  if (next === "custom") {
                    const today = getTodayLocalDateKey();
                    setRangeEnd(today);
                    setRangeStart(dateKeyMinusDays(today, 29));
                  }
                }}
                options={DATE_FILTER_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                }))}
                placeholder="بازه زمانی"
                searchable={false}
                className="min-w-38"
              />
            </div>

            {datePreset === "custom" && (
              <div className="flex-1 min-w-0 max-w-md w-full sm:w-auto">
                <JalaliDateRangePicker
                  from={rangeStart}
                  to={rangeEnd}
                  onChange={(from, to) => {
                    setRangeStart(from);
                    setRangeEnd(to);
                    setPage(1);
                  }}
                  placeholder="از تاریخ — تا تاریخ"
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
                />
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="eval-score-range"
                className="text-xs font-medium text-muted-foreground"
              >
                بازه امتیاز
              </label>
              <SearchableSelect
                id="eval-score-range"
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
                className="min-w-38"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0 min-w-0">
              <label
                htmlFor="eval-ref-search"
                className="text-xs font-medium text-muted-foreground shrink-0 whitespace-nowrap"
              >
                شناسه / کد ارزیابی
              </label>
              <div className="relative w-full sm:w-40 min-w-0">
                <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                  id="eval-ref-search"
                  value={refSearch}
                  onChange={(e) => {
                    setRefSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="چت یا EV-…"
                  className="w-full h-9 pr-8 pl-7 rounded-md border border-input bg-background text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                  dir="ltr"
                />
                {refSearch && (
                  <button
                    type="button"
                    onClick={() => setRefSearch("")}
                    className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted text-muted-foreground"
                    aria-label="پاک کردن"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
          <span className="text-xs text-muted-foreground shrink-0 pb-0.5">
            {toPersianDigits(filtered.length)} مورد
          </span>
        </div>
      </div>

      {/* Table */}
      <SectionCard title={`ارزیابی‌ها (${toPersianDigits(filtered.length)})`}>
        {isLoading ? (
          <DataLoading message="در حال بارگذاری ارزیابی‌های شما..." />
        ) : isError ? (
          <DataError
            message="خطا در دریافت ارزیابی‌ها"
            hint="ارتباط با سرور برقرار نشد. لطفاً اتصال اینترنت یا وضعیت سرور را بررسی کنید."
            onRetry={() => refetch()}
          />
        ) : evaluations.length === 0 ? (
          <DataEmpty
            icon={<Inbox className="size-5 text-muted-foreground" />}
            message="هنوز ارزیابی‌ای برای شما ثبت نشده است"
            hint="پس از ثبت اولین ارزیابی، نتایج آن در این صفحه نمایش داده می‌شود."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-muted-foreground border-b border-border bg-muted/30">
                    <th className="py-3 px-3 font-medium text-right font-mono text-xs">کد ارزیابی</th>
                    <th className="py-3 px-3 font-medium">{EVAL_CONVERSATION_DATE_LABEL}</th>
                    <th className="py-3 px-3 font-medium">{EVAL_REGISTERED_DATE_LABEL}</th>
                    <th className="py-3 px-3 font-medium text-right">شناسه چت</th>
                    <th className="py-3 px-3 font-medium">امتیاز</th>
                    <th className="py-3 px-3 font-medium text-center">بازخورد</th>
                    <th className="py-3 px-3 font-medium text-center">جزئیات</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((ev) => {
                    const critical = isCriticalEvaluation(
                      ev as unknown as Record<string, unknown>,
                      scoreThresholds,
                    );
                    return (
                      <tr
                        key={ev.id}
                        className={`border-b border-border/60 transition-colors ${
                          critical ? criticalEvaluationRowClass() : "hover:bg-muted/30"
                        }`}
                      >
                      <td className="py-3 px-3 text-right align-middle">
                        <EvaluationDbIdCell id={ev.id} compact />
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
                        <EvaluationRegisteredDate createdAt={ev.created_at} />
                      </td>
                      <td className="py-3 px-3 text-right align-middle font-mono text-sm text-muted-foreground whitespace-nowrap tabular-nums">
                        {ev.chat_id ? <bdi dir="ltr">#{ev.chat_id}</bdi> : "—"}
                      </td>
                      <td className="py-3 px-3">
                        <span className={`text-lg font-bold ${scoreColor(ev)}`}>
                          {toPersianDigits(Number(ev.final_score).toFixed(1))}
                        </span>
                        <span className="text-xs text-muted-foreground"> / ۱۰</span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <FeedbackBadge notes={ev.notes} hasNotes={ev.has_notes} />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <EvaluationExternalLink
                            evaluationId={ev.id}
                            chatId={ev.chat_id}
                            contactChannel={ev.contact_channel}
                          />
                          <button
                            onClick={() => {
                              setViewingEv(ev);
                              void apiGet<Evaluation>(`/api/agent-evaluations/${ev.id}`)
                                .then((full) => setViewingEv(full))
                                .catch(() => undefined);
                            }}
                            className="p-1.5 rounded-md hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors"
                            title="مشاهده جزئیات"
                          >
                            <Eye className="size-4" />
                          </button>
                          <Button
                            asChild
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-primary"
                            title="ثبت اعتراض برای این ارزیابی"
                          >
                            <Link to="/objections" search={{ evaluation: ev.id }}>
                              <MessageSquareWarning className="size-4" />
                            </Link>
                          </Button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {paginated.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-16 text-center text-muted-foreground">
                        {scoreRange !== "all" || datePreset !== "all" || refSearch.trim()
                          ? "ارزیابی‌ای با این فیلترها یافت نشد"
                          : "ارزیابی‌ای یافت نشد"}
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
                  {formatJalaliDate(viewingEv.period_date)}
                  {viewingEv.chat_id ? ` · #${viewingEv.chat_id}` : ""}
                  {` · ${formatEvaluationDbId(viewingEv.id)}`}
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
              {(() => {
                const viewingCritical = isCriticalEvaluation(
                  viewingEv as unknown as Record<string, unknown>,
                  scoreThresholds,
                );
                return (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                <div className="rounded-xl bg-muted/40 p-3">
                  <div className="text-[11px] text-muted-foreground mb-0.5">کد ارزیابی</div>
                  <div className="text-sm font-semibold font-mono" dir="ltr" title={viewingEv.id}>
                    {formatEvaluationDbId(viewingEv.id)}
                  </div>
                </div>
                <div className="rounded-xl bg-muted/40 p-3">
                  <div className="text-[11px] text-muted-foreground mb-0.5">شناسه چت</div>
                  <div className="text-sm font-semibold font-mono" dir="ltr">
                    {viewingEv.chat_id ? `#${viewingEv.chat_id}` : "—"}
                  </div>
                </div>
                <div
                  className={`rounded-xl p-3 text-center sm:col-span-3 ${
                    viewingCritical
                      ? criticalEvaluationSurfaceClass()
                      : "bg-primary/10"
                  }`}
                >
                  <div className="text-[11px] text-muted-foreground mb-0.5 flex items-center justify-center gap-1.5">
                    امتیاز نهایی
                    {viewingCritical && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                        بحرانی
                      </span>
                    )}
                  </div>
                  <div
                    className={`text-2xl font-bold ${
                      viewingCritical ? criticalEvaluationScoreClass() : "text-primary"
                    }`}
                  >
                    {toPersianDigits(Number(viewingEv.final_score).toFixed(1))}
                    <span className="text-xs text-muted-foreground font-normal"> / ۱۰</span>
                  </div>
                </div>
              </div>
                );
              })()}

              {viewingEv.chat_id ? (
                <EvaluationExternalLink
                  evaluationId={viewingEv.id}
                  chatId={viewingEv.chat_id}
                  contactChannel={viewingEv.contact_channel}
                  variant="button"
                />
              ) : null}

              {viewingEv.chat_topic && (
                <div className="flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm w-fit">
                  <span className="text-muted-foreground text-xs">موضوع:</span>
                  <span className="font-medium text-primary">{viewingEv.chat_topic}</span>
                </div>
              )}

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

              {/* Notes (only feedback meant for the agent — internal_notes intentionally hidden) */}
              {viewingEv.notes ? (
                <div className="rounded-xl bg-secondary/40 p-4 text-sm">
                  <div className="text-xs font-semibold text-muted-foreground mb-1">بازخورد</div>
                  <div>{viewingEv.notes}</div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  یادداشتی برای این ارزیابی ثبت نشده است
                </p>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-border flex flex-wrap items-center justify-end gap-2">
              <Button asChild variant="default" className="gap-1.5">
                <Link to="/objections" search={{ evaluation: viewingEv.id }}>
                  <MessageSquareWarning className="size-4" />
                  ثبت اعتراض برای این ارزیابی
                </Link>
              </Button>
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
