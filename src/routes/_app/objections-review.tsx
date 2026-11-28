import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, ClipboardList, Eye, Loader2, Pencil, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/searchable-select";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { DataEmpty, DataError, DataLoading } from "@/components/data-state";
import { EvaluationDbIdCell } from "@/components/evaluation-ref-ids";
import { EvaluationExternalLink } from "@/components/evaluation-external-link";
import { ObjectionChangeHistoryButton } from "@/components/objection-change-history-dialog";
import { useRequireRole } from "@/hooks/use-require-role";
import { useAuth, canSeeQcIdentity, getPrimaryRole } from "@/hooks/use-auth";
import { useApiQuery } from "@/hooks/use-api-query";
import { useScoreThresholds } from "@/hooks/use-score-thresholds";
import { apiGet, apiPatch } from "@/lib/api";
import {
  criticalEvaluationRowClass,
  criticalEvaluationScoreClass,
  isCriticalScore,
} from "@/lib/evaluation-score";
import { formatEvaluationDbId } from "@/lib/evaluation-ref";
import {
  OBJECTION_STATUS_LABELS,
  QC_STATUS_FILTER_OPTIONS,
  AGENT_FILTER_ALL,
  EVALUATOR_FILTER_ALL,
  canManagerMarkDiscussed,
  managerDiscussedLabel,
  managerDiscussedVariant,
  objectionFilterEmptyMessage,
  objectionStatusVariant,
  shortRefId,
  type EvaluationObjection,
  type QcStatusFilter,
} from "@/lib/objections";
import { displayQcName, QC_IDENTITY_FALLBACK } from "@/lib/qc-identity";
import { formatJalaliDate, toPersianDigits } from "@/lib/persian";
import { EVAL_CONVERSATION_DATE_LABEL } from "@/lib/evaluation-date-labels";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/objections-review")({
  validateSearch: (search: Record<string, unknown>) => ({
    agent:
      typeof search.agent === "string" && search.agent.trim().length > 0
        ? search.agent.trim()
        : undefined,
    evaluator:
      typeof search.evaluator === "string" && search.evaluator.trim().length > 0
        ? search.evaluator.trim()
        : undefined,
  }),
  component: ObjectionsReviewPageGuard,
});

function ObjectionsReviewPageGuard() {
  const { allowed, loading } = useRequireRole(["manager", "supervisor", "qc_expert"]);
  if (loading || !allowed) return null;
  return <ObjectionsReviewPage />;
}

const PAGE_SIZE = 15;

function ObjectionsReviewPage() {
  const { roles, user } = useAuth();
  const routeSearch = Route.useSearch();
  const scoreThresholds = useScoreThresholds();
  const primaryRole = getPrimaryRole(roles);
  const canRespond = primaryRole === "qc_expert";
  const isManagerView = primaryRole === "manager" || primaryRole === "supervisor";
  const showQcIdentity = canSeeQcIdentity(roles);

  const tableCols = useMemo(
    () =>
      [
        { key: "evalCode", label: "کد ارزیابی", className: "min-w-[88px] font-mono text-xs" },
        { key: "agent", label: "کارشناس", className: "min-w-[110px]" },
        ...(showQcIdentity
          ? [{ key: "evaluator", label: "کارشناس QC", className: "min-w-[110px]" }]
          : []),
        { key: "ticket", label: "شناسه چت", className: "min-w-[100px]" },
        { key: "date", label: EVAL_CONVERSATION_DATE_LABEL, className: "min-w-[96px]" },
        { key: "score", label: "امتیاز", className: "w-14" },
        { key: "qc", label: "وضعیت QC", className: "min-w-[96px]" },
        { key: "manager", label: "بررسی با کارشناس", className: "min-w-[110px]" },
        { key: "action", label: "عملیات", className: "w-32 text-center" },
      ] as const,
    [showQcIdentity],
  );

  const qc = useQueryClient();
  const [qcStatusFilter, setQcStatusFilter] = useState<QcStatusFilter>(
    () => (primaryRole === "qc_expert" ? "pending" : "all"),
  );
  const [agentFilter, setAgentFilter] = useState(
    () => routeSearch.agent ?? AGENT_FILTER_ALL,
  );
  // QC experts default to «my evaluations» so they don't hunt through everyone's queue.
  const [evaluatorFilter, setEvaluatorFilter] = useState(() => {
    if (routeSearch.evaluator) return routeSearch.evaluator;
    if (primaryRole === "qc_expert" && user?.id) return user.id;
    return EVALUATOR_FILTER_ALL;
  });
  const [chatIdSearch, setChatIdSearch] = useState("");
  const [chatIdDebounced, setChatIdDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<EvaluationObjection | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reviewNotes, setReviewNotes] = useState("");

  useEffect(() => {
    if (routeSearch.agent) setAgentFilter(routeSearch.agent);
  }, [routeSearch.agent]);

  useEffect(() => {
    if (routeSearch.evaluator) {
      setEvaluatorFilter(routeSearch.evaluator);
      return;
    }
    if (primaryRole === "qc_expert" && user?.id && evaluatorFilter === EVALUATOR_FILTER_ALL) {
      setEvaluatorFilter(user.id);
    }
  }, [routeSearch.evaluator, primaryRole, user?.id]);

  useEffect(() => {
    const t = window.setTimeout(() => setChatIdDebounced(chatIdSearch.trim()), 300);
    return () => window.clearTimeout(t);
  }, [chatIdSearch]);

  useEffect(() => {
    setPage(1);
  }, [qcStatusFilter, agentFilter, evaluatorFilter, chatIdDebounced]);

  const { data: summary } = useApiQuery({
    queryKey: ["objections", "summary"],
    queryFn: () =>
      apiGet<{
        pending: number;
        approved: number;
        rejected: number;
        undiscussed: number;
        total: number;
      }>("/api/objections/summary"),
  });

  const { data: agents = [] } = useApiQuery({
    queryKey: ["agents-list"],
    queryFn: () => apiGet<Array<{ id: string; full_name?: string }>>("/api/support-agents"),
  });

  const { data: qcEvaluators = [] } = useApiQuery({
    queryKey: ["qc-evaluators"],
    queryFn: () => apiGet<Array<{ id: string; full_name?: string }>>("/api/qc-evaluators"),
    enabled: showQcIdentity || canRespond,
  });

  type ObjectionsPageResponse = {
    items: EvaluationObjection[];
    total: number;
    page: number;
    pageSize: number;
  };

  const { data, isLoading, isError, isFetching, refetch } = useApiQuery({
    queryKey: [
      "objections",
      "review",
      primaryRole,
      qcStatusFilter,
      agentFilter,
      evaluatorFilter,
      chatIdDebounced,
      page,
    ],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const qs = new URLSearchParams();
      qs.set("page", String(page));
      qs.set("pageSize", String(PAGE_SIZE));
      qs.set("view", "list");
      if (qcStatusFilter !== "all") qs.set("status", qcStatusFilter);
      if (agentFilter !== AGENT_FILTER_ALL) qs.set("agent_id", agentFilter);
      if (evaluatorFilter !== EVALUATOR_FILTER_ALL) qs.set("evaluator_id", evaluatorFilter);
      if (chatIdDebounced) qs.set("chat_id", chatIdDebounced);
      const raw = await apiGet<ObjectionsPageResponse | EvaluationObjection[]>(
        `/api/objections?${qs.toString()}`,
      );
      if (Array.isArray(raw)) {
        return { items: raw, total: raw.length, page: 1, pageSize: raw.length };
      }
      return {
        items: Array.isArray(raw.items) ? raw.items : [],
        total: Number(raw.total ?? 0),
        page: Number(raw.page ?? page),
        pageSize: Number(raw.pageSize ?? PAGE_SIZE),
      };
    },
  });

  const paginated = data?.items ?? [];
  const totalItems = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  // Only clamp after a real response — never while total is transiently 0 during a page fetch
  // (that used to snap back to page 1 after a few next-clicks).
  useEffect(() => {
    if (!data || isFetching) return;
    if (page > totalPages) setPage(totalPages);
  }, [data, isFetching, page, totalPages]);

  const agentOptions = useMemo(
    () =>
      [...agents]
        .map((a) => ({ id: String(a.id), name: a.full_name?.trim() || "کارشناس" }))
        .sort((a, b) => a.name.localeCompare(b.name, "fa")),
    [agents],
  );

  const evaluatorOptions = useMemo(() => {
    const rows = [...qcEvaluators]
      .map((a) => ({ id: String(a.id), name: a.full_name?.trim() || "کارشناس QC" }))
      .sort((a, b) => a.name.localeCompare(b.name, "fa"));
    // Ensure current user appears even if not yet in /api/qc-evaluators (role lag).
    if (user?.id && !rows.some((r) => r.id === user.id)) {
      rows.unshift({ id: user.id, name: "ارزیابی‌های من" });
    }
    return rows;
  }, [qcEvaluators, user?.id]);

  const reviewMutation = useMutation({
    mutationFn: ({ id, status, notes }: { id: string; status: "approved" | "rejected"; notes: string }) =>
      apiPatch<EvaluationObjection>(`/api/objections/${id}`, {
        status,
        qc_notes: notes || null,
      }),
    onSuccess: (_, vars) => {
      toast.success(vars.status === "approved" ? "اعتراض تأیید شد" : "اعتراض رد شد");
      setSelected(null);
      setReviewNotes("");
      void qc.invalidateQueries({ queryKey: ["objections"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "خطا در ثبت پاسخ"),
  });

  const managerMutation = useMutation({
    mutationFn: (id: string) =>
      apiPatch<EvaluationObjection>(`/api/objections/${id}/manager`, {
        discussed_with_agent: true,
      }),
    onSuccess: () => {
      toast.success("بررسی با کارشناس ثبت شد");
      setSelected(null);
      void qc.invalidateQueries({ queryKey: ["objections"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "خطا در ثبت"),
  });

  const openItem = (o: EvaluationObjection) => {
    setSelected(o);
    setReviewNotes("");
    setDetailLoading(true);
    void apiGet<EvaluationObjection>(`/api/objections/${o.id}`)
      .then((full) => setSelected(full))
      .catch(() => undefined)
      .finally(() => setDetailLoading(false));
  };

  const handleReview = (status: "approved" | "rejected") => {
    if (!selected || !canRespond) return;
    reviewMutation.mutate({ id: selected.id, status, notes: reviewNotes.trim() });
  };

  const handleManagerConfirm = () => {
    if (!selected || !isManagerView) return;
    managerMutation.mutate(selected.id);
  };

  const pageTitle = canRespond ? "پاسخ به اعتراض‌ها" : "اعتراض‌ها";
  const pageDesc = canRespond
    ? "اعتراض‌های کارشناسان را بررسی کنید."
    : "در صورت نیاز با کارشناس صحبت کنید و بررسی را ثبت کنید.";

  return (
    <div className="w-full space-y-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">{pageTitle}</h1>
        <p className="text-sm text-muted-foreground mt-1">{pageDesc}</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>در انتظار QC</CardDescription>
            <CardTitle className="text-2xl">
              {toPersianDigits(summary?.pending ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>بررسی نشده با کارشناس</CardDescription>
            <CardTitle className="text-2xl">
              {toPersianDigits(summary?.undiscussed ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>همه اعتراض‌ها</CardDescription>
            <CardTitle className="text-2xl">{toPersianDigits(summary?.total ?? 0)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>QC تأیید کرده</CardDescription>
            <CardTitle className="text-2xl">
              {toPersianDigits(summary?.approved ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ClipboardList className="size-4 text-primary" />
            لیست اعتراض‌ها
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="objection-qc-filter" className="text-xs text-muted-foreground">
                وضعیت QC
              </Label>
              <SearchableSelect
                id="objection-qc-filter"
                value={qcStatusFilter}
                onValueChange={(v) => setQcStatusFilter(v as QcStatusFilter)}
                options={QC_STATUS_FILTER_OPTIONS.map((o) => ({
                  value: o.value,
                  label: o.label,
                }))}
                className="w-full"
              />
            </div>
            {(showQcIdentity || canRespond) && (
              <div className="space-y-1.5">
                <Label htmlFor="objection-evaluator-filter" className="text-xs text-muted-foreground">
                  کارشناس QC (ارزیاب)
                </Label>
                <SearchableSelect
                  id="objection-evaluator-filter"
                  value={evaluatorFilter}
                  onValueChange={setEvaluatorFilter}
                  options={[
                    { value: EVALUATOR_FILTER_ALL, label: "همه کارشناسان QC" },
                    ...evaluatorOptions.map((a) => ({
                      value: a.id,
                      label: user?.id === a.id ? `${a.name} (من)` : a.name,
                    })),
                  ]}
                  searchable
                  searchPlaceholder="جستجوی نام QC..."
                  className="w-full"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="objection-agent-filter" className="text-xs text-muted-foreground">
                کارشناس پشتیبانی
              </Label>
              <SearchableSelect
                id="objection-agent-filter"
                value={agentFilter}
                onValueChange={setAgentFilter}
                options={[
                  { value: AGENT_FILTER_ALL, label: "همه کارشناسان" },
                  ...agentOptions.map((a) => ({ value: a.id, label: a.name })),
                ]}
                searchable
                className="w-full"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="objection-chat-search" className="text-xs text-muted-foreground">
                جستجوی شناسه چت
              </Label>
              <div className="relative">
                <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                  id="objection-chat-search"
                  value={chatIdSearch}
                  onChange={(e) => setChatIdSearch(e.target.value)}
                  placeholder="شناسه چت..."
                  className="w-full h-9 pr-8 pl-3 rounded-md border border-input bg-background text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                  dir="ltr"
                />
              </div>
            </div>
          </div>

          {isLoading ? (
                <DataLoading message="در حال بارگذاری اعتراض‌ها..." />
              ) : isError ? (
                <DataError message="خطا در دریافت اعتراض‌ها" onRetry={() => refetch()} />
              ) : totalItems === 0 ? (
                <DataEmpty
                  message={objectionFilterEmptyMessage({
                    qcStatus: qcStatusFilter,
                    agentId: agentFilter,
                    evaluatorId: evaluatorFilter,
                    chatIdContains: chatIdSearch,
                  })}
                />
              ) : (
                <>
                  <div
                    className={cn(
                      "rounded-lg border overflow-x-auto transition-opacity",
                      isFetching && !isLoading ? "opacity-60" : "opacity-100",
                    )}
                  >
                    <Table dir="rtl" className="min-w-[760px]">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          {tableCols.map((col) => (
                            <TableHead
                              key={col.key}
                              className={`text-right align-middle h-11 ${col.className}`}
                            >
                              {col.label}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginated.map((o) => {
                          const critical =
                            o.final_score != null &&
                            isCriticalScore(o.final_score, scoreThresholds);
                          return (
                          <TableRow
                            key={o.id}
                            className={critical ? criticalEvaluationRowClass() : "hover:bg-muted/40"}
                          >
                            <TableCell className="text-right align-middle">
                              <EvaluationDbIdCell id={o.evaluation_id} compact />
                            </TableCell>
                            <TableCell className="text-right align-middle font-medium">
                              {o.agent_name ?? "—"}
                            </TableCell>
                            {showQcIdentity && (
                              <TableCell className="text-right align-middle text-sm">
                                {displayQcName(o.evaluator_name)}
                              </TableCell>
                            )}
                            <TableCell className="text-right align-middle font-mono text-xs">
                              {o.chat_id?.trim() ? `#${o.chat_id.trim()}` : "—"}
                            </TableCell>
                            <TableCell className="text-right align-middle">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>{o.period_date ? formatJalaliDate(o.period_date) : "—"}</span>
                                {critical && (
                                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                                    بحرانی
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell
                              className={`text-right align-middle font-semibold ${
                                critical ? criticalEvaluationScoreClass() : ""
                              }`}
                            >
                              {o.final_score != null ? toPersianDigits(o.final_score.toFixed(1)) : "—"}
                            </TableCell>
                            <TableCell className="text-right align-middle">
                              <Badge variant={objectionStatusVariant(o.status)}>
                                {OBJECTION_STATUS_LABELS[o.status]}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right align-middle">
                              <Badge variant={managerDiscussedVariant(o)}>
                                {managerDiscussedLabel(o)}
                              </Badge>
                            </TableCell>
                            <TableCell className="align-middle text-center">
                              <div className="inline-flex items-center justify-center gap-1">
                                <EvaluationExternalLink
                                  evaluationId={o.evaluation_id}
                                  chatId={o.chat_id}
                                  contactChannel={o.contact_channel}
                                />
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-8 gap-1 w-full max-w-[5.5rem]"
                                  onClick={() => openItem(o)}
                                >
                                  <Eye className="size-3.5 shrink-0" />
                                  <span className="truncate">جزئیات</span>
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  {totalPages > 1 && (
                    <div className="flex items-center justify-between mt-4 pt-4 border-t border-border/60">
                      <span className="text-xs text-muted-foreground">
                        صفحه {toPersianDigits(currentPage)} از {toPersianDigits(totalPages)} ·{" "}
                        {toPersianDigits(totalItems)} مورد
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-8"
                          disabled={currentPage === 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronRight className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-8"
                          disabled={currentPage === totalPages}
                          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        >
                          <ChevronLeft className="size-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
        </CardContent>
      </Card>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent
          className={cn(
            "sm:max-w-lg gap-0 p-0 overflow-hidden",
            "flex flex-col max-h-[min(90vh,720px)]",
          )}
          dir="rtl"
        >
          {selected && (
            <>
              <DialogHeader className="shrink-0 px-6 pt-6 pb-4 pe-12 space-y-3 text-right sm:text-right">
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle className="text-lg text-right">
                    {selected.status === "pending" && canRespond
                      ? "پاسخ QC به اعتراض"
                      : canManagerMarkDiscussed(selected) && isManagerView
                        ? "ثبت بررسی با کارشناس"
                        : "جزئیات اعتراض"}
                  </DialogTitle>
                  <Badge variant={objectionStatusVariant(selected.status)}>
                    {OBJECTION_STATUS_LABELS[selected.status]}
                  </Badge>
                </div>
                <DialogDescription className="sr-only">جزئیات اعتراض</DialogDescription>

                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg border bg-muted/30 px-3 py-2">
                    <p className="text-[11px] text-muted-foreground mb-0.5">کارشناس پشتیبانی</p>
                    <p className="font-medium truncate">{selected.agent_name ?? "—"}</p>
                  </div>
                  <div className="rounded-lg border bg-muted/30 px-3 py-2">
                    <p className="text-[11px] text-muted-foreground mb-0.5">کارشناس QC</p>
                    <p className="font-medium truncate">
                      {showQcIdentity
                        ? (selected.evaluator_name?.trim() || "—")
                        : QC_IDENTITY_FALLBACK}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/30 px-3 py-2">
                    <p className="text-[11px] text-muted-foreground mb-0.5">
                      {EVAL_CONVERSATION_DATE_LABEL}
                    </p>
                    <p className="font-medium">
                      {selected.period_date ? formatJalaliDate(selected.period_date) : "—"}
                    </p>
                  </div>
                  <div
                    className={`rounded-lg border px-3 py-2 ${
                      selected.final_score != null &&
                      isCriticalScore(selected.final_score, scoreThresholds)
                        ? "border-destructive/30 bg-destructive/10"
                        : "bg-muted/30"
                    }`}
                  >
                    <p className="text-[11px] text-muted-foreground mb-0.5 flex items-center gap-1.5">
                      امتیاز
                      {selected.final_score != null &&
                        isCriticalScore(selected.final_score, scoreThresholds) && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                            بحرانی
                          </span>
                        )}
                    </p>
                    <p
                      className={`font-medium ${
                        selected.final_score != null &&
                        isCriticalScore(selected.final_score, scoreThresholds)
                          ? criticalEvaluationScoreClass()
                          : "text-primary"
                      }`}
                    >
                      {selected.final_score != null
                        ? `${toPersianDigits(selected.final_score.toFixed(1))} / ۱۰`
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/30 px-3 py-2">
                    <p className="text-[11px] text-muted-foreground mb-0.5">کد ارزیابی</p>
                    <p className="font-mono font-medium text-xs" dir="ltr">
                      {formatEvaluationDbId(selected.evaluation_id)}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/30 px-3 py-2">
                    <p className="text-[11px] text-muted-foreground mb-0.5">کد اعتراض</p>
                    <p className="font-mono font-medium text-xs">{shortRefId(selected.id)}</p>
                  </div>
                  <div className="rounded-lg border bg-muted/30 px-3 py-2 col-span-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] text-muted-foreground mb-0.5">شناسه چت</p>
                      <p className="font-mono font-medium">
                        {selected.chat_id?.trim() ? `#${selected.chat_id.trim()}` : "—"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <EvaluationExternalLink
                        evaluationId={selected.evaluation_id}
                        chatId={selected.chat_id}
                        contactChannel={selected.contact_channel}
                        variant="button"
                      />
                      <Button asChild variant="outline" size="sm" className="gap-1.5 h-9">
                        <Link
                          to="/conversations"
                          search={{
                            case: undefined,
                            preset: undefined,
                            from: undefined,
                            to: undefined,
                            dateBy: undefined,
                            qc: undefined,
                            ref:
                              selected.chat_id?.trim() ||
                              formatEvaluationDbId(selected.evaluation_id),
                          }}
                        >
                          <Pencil className="size-3.5" />
                          ویرایش ارزیابی
                        </Link>
                      </Button>
                      <ObjectionChangeHistoryButton objectionId={selected.id} />
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <Separator className="shrink-0" />

              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-4 text-sm">
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">متن اعتراض</Label>
                  <div className="rounded-lg border bg-muted/20 px-4 py-3 leading-relaxed whitespace-pre-wrap break-words">
                    {detailLoading && !selected.message
                      ? "در حال بارگذاری متن اعتراض..."
                      : selected.message || "—"}
                  </div>
                </div>

                {selected.qc_notes && selected.status !== "pending" && (
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">پاسخ QC</Label>
                    <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 leading-relaxed whitespace-pre-wrap break-words">
                      {selected.qc_notes}
                    </div>
                  </div>
                )}

                {selected.status === "pending" && canRespond && (
                  <div className="space-y-2">
                    <Label htmlFor="review-notes">پاسخ به کارشناس (اختیاری)</Label>
                    <Textarea
                      id="review-notes"
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      rows={3}
                      placeholder="توضیح تصمیم QC..."
                    />
                  </div>
                )}
              </div>

              <Separator className="shrink-0" />

              <DialogFooter className="shrink-0 px-6 py-4 gap-2 flex-row-reverse sm:flex-row-reverse sm:justify-start border-t-0">
                {selected.status === "pending" && canRespond ? (
                  <>
                    <Button
                      className="gap-1.5"
                      disabled={reviewMutation.isPending}
                      onClick={() => handleReview("approved")}
                    >
                      {reviewMutation.isPending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Check className="size-4" />
                      )}
                      تأیید اعتراض
                    </Button>
                    <Button
                      variant="destructive"
                      className="gap-1.5"
                      disabled={reviewMutation.isPending}
                      onClick={() => handleReview("rejected")}
                    >
                      <X className="size-4" />
                      رد اعتراض
                    </Button>
                    <Button variant="outline" onClick={() => setSelected(null)}>
                      بستن
                    </Button>
                  </>
                ) : canManagerMarkDiscussed(selected) && isManagerView ? (
                  <>
                    <Button
                      className="gap-1.5 min-w-28"
                      disabled={managerMutation.isPending}
                      onClick={handleManagerConfirm}
                    >
                      {managerMutation.isPending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Check className="size-4" />
                      )}
                      ثبت بررسی
                    </Button>
                    <Button variant="outline" onClick={() => setSelected(null)}>
                      بستن
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" onClick={() => setSelected(null)}>
                    بستن
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
