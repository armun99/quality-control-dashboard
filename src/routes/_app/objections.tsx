import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Info,
  Loader2,
  MessageSquareWarning,
  Search,
  Send,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { JalaliDateRangePicker } from "@/components/jalali-date-range-picker";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { useRequireRole } from "@/hooks/use-require-role";
import { useAuth } from "@/hooks/use-auth";
import { useApiQuery } from "@/hooks/use-api-query";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { SelectedEvaluationPreview } from "@/components/evaluation-ref-badges";
import { ObjectionChangeHistoryButton } from "@/components/objection-change-history-dialog";
import { SatisfactionButtons } from "@/components/satisfaction-buttons";
import type { AgentSatisfaction } from "@/lib/agent-satisfaction";
import { parseAgentSatisfaction } from "@/lib/agent-satisfaction";
import {
  evaluationTicketLabel,
  shortRefId,
  OBJECTION_STATUS_LABELS,
  QC_STATUS_FILTER_OPTIONS,
  managerDiscussedLabel,
  managerDiscussedVariant,
  objectionFilterEmptyMessage,
  objectionStatusVariant,
  type EvaluationObjection,
  type QcStatusFilter,
} from "@/lib/objections";
import { buildAgentEvaluationsQuery } from "@/lib/agent-evaluations-query";
import { formatEvaluationDbId } from "@/lib/evaluation-ref";
import { EvaluationDbIdCell } from "@/components/evaluation-ref-ids";
import { useScoreThresholds } from "@/hooks/use-score-thresholds";
import {
  criticalEvaluationRowClass,
  criticalEvaluationScoreClass,
  isCriticalEvaluation,
  isCriticalScore,
} from "@/lib/evaluation-score";
import { formatJalaliDate, toPersianDigits } from "@/lib/persian";
import { EVAL_CONVERSATION_DATE_LABEL } from "@/lib/evaluation-date-labels";

export const Route = createFileRoute("/_app/objections")({
  validateSearch: (search: Record<string, unknown>) => ({
    evaluation:
      typeof search.evaluation === "string" && search.evaluation.trim().length > 0
        ? search.evaluation.trim()
        : undefined,
  }),
  component: ObjectionsPageGuard,
});

type EvaluationOption = {
  id: string;
  period_date: string;
  final_score: number;
  tone?: number;
  empathy_assurance?: number;
  problem_solving?: number;
  clarity?: number;
  chat_id: string | null;
  chat_topic: string | null;
};

const TABLE_COLS = [
  { key: "evalCode", label: "کد ارزیابی", className: "min-w-[88px] font-mono text-xs" },
  { key: "ticket", label: "شناسه چت", className: "min-w-[100px]" },
  { key: "evalDate", label: EVAL_CONVERSATION_DATE_LABEL, className: "min-w-[96px]" },
  { key: "score", label: "امتیاز", className: "w-14" },
  { key: "submitted", label: "تاریخ ثبت اعتراض", className: "min-w-[96px]" },
  { key: "qcStatus", label: "وضعیت QC", className: "min-w-[110px]" },
  { key: "managerStatus", label: "بررسی با سرپرست", className: "min-w-[120px]" },
  { key: "action", label: "عملیات", className: "w-28 text-center" },
] as const;

function ObjectionsPageGuard() {
  const { allowed, loading } = useRequireRole(["support_agent"]);
  if (loading || !allowed) return null;
  return <ObjectionsPage />;
}

function ObjectionDetailDialog({
  objection,
  onClose,
  onObjectionUpdate,
}: {
  objection: EvaluationObjection | null;
  onClose: () => void;
  onObjectionUpdate: (updated: EvaluationObjection) => void;
}) {
  const queryClient = useQueryClient();
  const scoreThresholds = useScoreThresholds();

  const satisfactionMutation = useMutation({
    mutationFn: ({ id, satisfaction }: { id: string; satisfaction: AgentSatisfaction }) =>
      apiPatch<EvaluationObjection>(`/api/objections/${id}/agent-satisfaction`, { satisfaction }),
    onSuccess: (row, vars) => {
      const satisfaction = row.agent_satisfaction ?? vars.satisfaction;
      const updated: EvaluationObjection = {
        ...row,
        agent_satisfaction: parseAgentSatisfaction(satisfaction) ?? vars.satisfaction,
      };
      onObjectionUpdate(updated);
      void queryClient.invalidateQueries({ queryKey: ["objections"] });
      toast.success("نظر شما ثبت شد");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "خطا در ثبت نظر"),
  });

  if (!objection) return null;

  const scoreCritical =
    objection.final_score != null && isCriticalScore(objection.final_score, scoreThresholds);

  return (
    <Dialog open={!!objection} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="w-[calc(100%-2rem)] max-w-lg max-h-[min(90vh,40rem)] gap-0 p-0 overflow-hidden flex flex-col sm:rounded-xl data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100"
        dir="rtl"
      >
        <DialogHeader className="shrink-0 px-5 pt-5 pb-4 pe-12 space-y-3 text-right sm:text-right border-b border-border/60">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="text-lg font-semibold text-right">جزئیات اعتراض</DialogTitle>
            <Badge variant={objectionStatusVariant(objection.status)}>
              {OBJECTION_STATUS_LABELS[objection.status]}
            </Badge>
          </div>
          <DialogDescription className="sr-only">جزئیات اعتراض ثبت‌شده</DialogDescription>

          <div className="grid grid-cols-2 gap-2.5 text-sm">
            <div className="rounded-lg border bg-muted/30 px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground mb-1">کد ارزیابی</p>
              <p className="font-mono font-medium" dir="ltr">
                {formatEvaluationDbId(objection.evaluation_id)}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground mb-1">شناسه چت</p>
              <p className="font-mono font-medium">
                {objection.chat_id?.trim() ? `#${objection.chat_id.trim()}` : "—"}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground mb-1">کد اعتراض</p>
              <p className="font-mono font-medium">{shortRefId(objection.id)}</p>
            </div>
            <div className="rounded-lg border bg-muted/30 px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground mb-1">{EVAL_CONVERSATION_DATE_LABEL}</p>
              <p className="font-medium">
                {objection.period_date ? formatJalaliDate(objection.period_date) : "—"}
              </p>
            </div>
            <div
              className={`rounded-lg border px-3 py-2.5 ${
                scoreCritical ? "border-destructive/30 bg-destructive/10" : "bg-muted/30"
              }`}
            >
              <p className="text-[11px] text-muted-foreground mb-1 flex items-center gap-1.5">
                امتیاز
                {scoreCritical && (
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                    بحرانی
                  </span>
                )}
              </p>
              <p
                className={`font-medium ${
                  scoreCritical ? criticalEvaluationScoreClass() : "text-primary"
                }`}
              >
                {objection.final_score != null
                  ? `${toPersianDigits(objection.final_score.toFixed(1))} / ۱۰`
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground mb-1">تاریخ ثبت اعتراض</p>
              <p className="font-medium">{formatJalaliDate(objection.created_at.slice(0, 10))}</p>
            </div>
            {objection.chat_topic && (
              <div className="rounded-lg border bg-muted/30 px-3 py-2.5 col-span-2">
                <p className="text-[11px] text-muted-foreground mb-1">موضوع چت</p>
                <p className="font-medium">{objection.chat_topic}</p>
              </div>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4 text-sm">
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">متن اعتراض شما</Label>
            <div className="rounded-lg border bg-muted/20 px-4 py-3 leading-relaxed">
              {objection.message}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">پاسخ QC</Label>
            <div className="rounded-lg border px-4 py-3 space-y-2">
              <Badge variant={objectionStatusVariant(objection.status)}>
                {OBJECTION_STATUS_LABELS[objection.status]}
              </Badge>
              {objection.qc_notes ? (
                <p className="text-sm leading-relaxed text-muted-foreground">{objection.qc_notes}</p>
              ) : objection.status === "pending" ? (
                <p className="text-xs text-muted-foreground">هنوز پاسخی از QC ثبت نشده است.</p>
              ) : null}
              {objection.reviewed_at && objection.status !== "pending" && (
                <p className="text-[11px] text-muted-foreground">
                  تاریخ پاسخ: {formatJalaliDate(objection.reviewed_at.slice(0, 10))}
                </p>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="shrink-0 px-5 py-4 border-t border-border/60 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:space-x-0">
          {objection.status !== "pending" ? (
            <SatisfactionButtons
              value={objection.agent_satisfaction}
              loading={satisfactionMutation.isPending}
              label="رضایت شما از پاسخ QC"
              onSelect={(satisfaction) =>
                satisfactionMutation.mutate({ id: objection.id, satisfaction })
              }
            />
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
            <ObjectionChangeHistoryButton objectionId={objection.id} />
            <Button variant="outline" onClick={onClose}>
              بستن
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ObjectionsPage() {
  const { user } = useAuth();
  const routeSearch = Route.useSearch();
  const scoreThresholds = useScoreThresholds();
  const qc = useQueryClient();
  const [evaluationId, setEvaluationId] = useState("");
  const [message, setMessage] = useState("");
  const [qcStatusFilter, setQcStatusFilter] = useState<QcStatusFilter>("all");
  const [chatIdSearch, setChatIdSearch] = useState("");
  const [chatIdDebounced, setChatIdDebounced] = useState("");
  /** Server-side lookup for evaluation picker (chat id / EV- code / uuid). */
  const [evalPickerSearch, setEvalPickerSearch] = useState("");
  const [evalPickerDebounced, setEvalPickerDebounced] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [listPage, setListPage] = useState(1);
  const PAGE_SIZE = 15;
  const [selectedObjection, setSelectedObjection] = useState<EvaluationObjection | null>(null);
  const [prefillHandled, setPrefillHandled] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setChatIdDebounced(chatIdSearch.trim()), 300);
    return () => window.clearTimeout(t);
  }, [chatIdSearch]);

  useEffect(() => {
    const t = window.setTimeout(() => setEvalPickerDebounced(evalPickerSearch.trim()), 300);
    return () => window.clearTimeout(t);
  }, [evalPickerSearch]);

  useEffect(() => {
    setListPage(1);
  }, [qcStatusFilter, chatIdDebounced, dateFrom, dateTo]);

  useEffect(() => {
    setPrefillHandled(false);
  }, [routeSearch.evaluation]);

  const { data: evaluations = [], isLoading: evLoading, isFetching: evFetching } = useApiQuery({
    queryKey: ["my-evaluations", user?.id, "for-objections", evalPickerDebounced],
    enabled: !!user,
    queryFn: async () => {
      const focused = evalPickerDebounced.length > 0;
      const rows = await apiGet<Array<Record<string, unknown>>>(
        `/api/agent-evaluations${buildAgentEvaluationsQuery({
          view: "picker",
          allTime: true,
          // Without search: recent window. With search: server matches chat_id / EV- / uuid.
          limit: focused ? 100 : 800,
          chat_id_contains: focused ? evalPickerDebounced : undefined,
        })}`,
      );
      return rows
        .filter((r) => String(r.agent_id) === user!.id)
        .map((r) => ({
          id: String(r.id),
          period_date: String(r.period_date ?? ""),
          final_score: Number(r.final_score ?? 0),
          tone: Number(r.tone ?? NaN),
          empathy_assurance: Number(r.empathy_assurance ?? NaN),
          problem_solving: Number(r.problem_solving ?? NaN),
          clarity: Number(r.clarity ?? NaN),
          chat_id: r.chat_id ? String(r.chat_id) : null,
          chat_topic: r.chat_topic ? String(r.chat_topic) : null,
        })) as EvaluationOption[];
    },
  });

  const { data: summary } = useApiQuery({
    queryKey: ["objections", "summary", user?.id],
    enabled: !!user,
    queryFn: () =>
      apiGet<{ pending: number; approved: number; rejected: number; total: number }>(
        "/api/objections/summary",
      ),
  });

  const { data: pendingLite = [], isLoading: pendingLoading } = useApiQuery({
    queryKey: ["objections", "pending-compact", user?.id],
    enabled: !!user,
    queryFn: () =>
      apiGet<Array<{ evaluation_id: string }>>(
        "/api/objections?status=pending&compact=1&limit=200",
      ),
  });

  const {
    data: objectionsPage,
    isLoading: objLoading,
    isError,
    refetch,
  } = useApiQuery({
    queryKey: [
      "objections",
      user?.id,
      "list",
      qcStatusFilter,
      chatIdDebounced,
      dateFrom,
      dateTo,
      listPage,
    ],
    enabled: !!user,
    queryFn: async () => {
      const qs = new URLSearchParams();
      qs.set("page", String(listPage));
      qs.set("pageSize", String(PAGE_SIZE));
      qs.set("view", "list");
      if (qcStatusFilter !== "all") qs.set("status", qcStatusFilter);
      if (chatIdDebounced) qs.set("chat_id", chatIdDebounced);
      if (dateFrom) qs.set("date_from", dateFrom);
      if (dateTo) qs.set("date_to", dateTo);
      const raw = await apiGet<{ items: EvaluationObjection[]; total: number } | EvaluationObjection[]>(
        `/api/objections?${qs.toString()}`,
      );
      if (Array.isArray(raw)) {
        return { items: raw, total: raw.length };
      }
      return {
        items: Array.isArray(raw.items) ? raw.items : [],
        total: Number(raw.total ?? 0),
      };
    },
  });

  const filteredObjections = objectionsPage?.items ?? [];
  const objectionsTotal = objectionsPage?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(objectionsTotal / PAGE_SIZE));

  useEffect(() => {
    if (listPage > totalPages) setListPage(totalPages);
  }, [listPage, totalPages]);

  const pendingEvalIds = useMemo(
    () => new Set(pendingLite.map((o) => o.evaluation_id)),
    [pendingLite],
  );

  const selectableEvaluations = useMemo(
    () => evaluations.filter((e) => !pendingEvalIds.has(e.id)),
    [evaluations, pendingEvalIds],
  );

  const selectedEvaluation = useMemo(
    () => evaluations.find((e) => e.id === evaluationId) ?? null,
    [evaluations, evaluationId],
  );

  // Prefill from /my-evaluations «ثبت اعتراض» link.
  useEffect(() => {
    const id = routeSearch.evaluation;
    if (!id || prefillHandled || evLoading || pendingLoading) return;
    if (pendingEvalIds.has(id)) {
      toast.info("برای این ارزیابی قبلاً اعتراض در انتظار ثبت شده است.");
      setPrefillHandled(true);
      return;
    }
    if (selectableEvaluations.some((e) => e.id === id)) {
      setEvaluationId(id);
      setPrefillHandled(true);
      return;
    }
    // Not in the recent list — drive a server lookup by evaluation id / EV- code.
    if (!evalPickerDebounced) {
      setEvalPickerSearch(id);
      return;
    }
    setPrefillHandled(true);
    toast.error("این ارزیابی در لیست قابل اعتراض شما پیدا نشد.");
  }, [
    routeSearch.evaluation,
    prefillHandled,
    evLoading,
    pendingLoading,
    selectableEvaluations,
    pendingEvalIds,
    evalPickerDebounced,
  ]);

  const statusCounts = {
    pending: summary?.pending ?? 0,
    approved: summary?.approved ?? 0,
    rejected: summary?.rejected ?? 0,
  };

  const submitMutation = useMutation({
    mutationFn: () =>
      apiPost<EvaluationObjection>("/api/objections", {
        evaluation_id: evaluationId,
        message: message.trim(),
      }),
    onSuccess: () => {
      const ticket = selectedEvaluation
        ? evaluationTicketLabel({
            chat_id: selectedEvaluation.chat_id,
            evaluation_id: selectedEvaluation.id,
            chat_topic: selectedEvaluation.chat_topic,
          })
        : "";
      toast.success(
        ticket
          ? `اعتراض برای ${ticket} ثبت شد و برای کارشناس QC ارسال می‌شود`
          : "اعتراض شما ثبت شد و برای کارشناس QC ارسال می‌شود",
      );
      setEvaluationId("");
      setMessage("");
      void qc.invalidateQueries({ queryKey: ["objections"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "خطا در ثبت اعتراض"),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evaluationId) {
      toast.error("یک ارزیابی انتخاب کنید");
      return;
    }
    if (message.trim().length < 10) {
      toast.error("متن اعتراض باید حداقل ۱۰ کاراکتر باشد");
      return;
    }
    submitMutation.mutate();
  };

  const emptyFormHint = evalPickerDebounced
    ? "ارزیابی با این شناسه پیدا نشد. شناسه چت یا کد EV را بررسی کنید."
    : evaluations.length === 0
      ? "هنوز ارزیابی‌ای برای شما ثبت نشده است. می‌توانید با شناسه چت یا کد ارزیابی جستجو کنید."
      : "برای هر ارزیابی فقط یک اعتراض «در انتظار» می‌توانید داشته باشید.";

  return (
    <div className="w-full space-y-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">ثبت اعتراض</h1>
        <p className="text-sm text-muted-foreground mt-1">
          در صورت مغایرت با ارزیابی، اعتراض خود را برای بررسی کارشناس QC ثبت کنید.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <MessageSquareWarning className="size-4 text-primary" />
            فرم اعتراض جدید
          </CardTitle>
          <CardDescription>ارزیابی و توضیحات اعتراض را وارد کنید.</CardDescription>
        </CardHeader>
        <CardContent>
          {evLoading && !evalPickerDebounced ? (
            <DataLoading />
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="eval-picker-search">جستجوی شناسه چت / کد ارزیابی</Label>
                <div className="relative">
                  <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                  <input
                    id="eval-picker-search"
                    value={evalPickerSearch}
                    onChange={(e) => {
                      setEvalPickerSearch(e.target.value);
                      setEvaluationId("");
                    }}
                    placeholder="مثال: ۱۲۳۴۵ یا EV-A1B2C3D4"
                    className="w-full h-10 pr-8 pl-8 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    dir="ltr"
                  />
                  {evalPickerSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setEvalPickerSearch("");
                        setEvaluationId("");
                      }}
                      className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted text-muted-foreground"
                      aria-label="پاک کردن جستجو"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  اگر ارزیابی در لیست اخیر نیست، شناسه چت یا کد EV را اینجا وارد کنید.
                  {evFetching && evalPickerDebounced ? " · در حال جستجو…" : ""}
                </p>
              </div>

              {selectableEvaluations.length === 0 ? (
                <Alert>
                  <Info className="size-4" />
                  <AlertTitle>ارزیابی قابل اعتراض پیدا نشد</AlertTitle>
                  <AlertDescription>{emptyFormHint}</AlertDescription>
                </Alert>
              ) : (
              <div className="space-y-2">
                <Label>ارزیابی</Label>
                <SearchableSelect
                  value={evaluationId}
                  onValueChange={setEvaluationId}
                  options={selectableEvaluations.map((ev) => {
                    const critical = isCriticalEvaluation(
                      ev as unknown as Record<string, unknown>,
                      scoreThresholds,
                    );
                    return {
                      value: ev.id,
                      label: `${ev.chat_id ? `#${ev.chat_id}` : formatEvaluationDbId(ev.id)} — ${formatJalaliDate(ev.period_date)} — ${toPersianDigits(ev.final_score.toFixed(1))}${critical ? " · بحرانی" : ""}${ev.chat_topic ? ` — ${ev.chat_topic}` : ""}`,
                      keywords: [
                        ev.id,
                        ev.id.replace(/-/g, ""),
                        ev.chat_id ?? "",
                        formatEvaluationDbId(ev.id),
                        ev.chat_topic ?? "",
                        critical ? "بحرانی" : "",
                      ].join(" "),
                    };
                  })}
                  placeholder="انتخاب ارزیابی..."
                  searchPlaceholder="فیلتر در نتایج…"
                  triggerClassName="h-10"
                />
                {selectedEvaluation && (
                  <div
                    className={`rounded-lg border p-3 ${
                      isCriticalEvaluation(
                        selectedEvaluation as unknown as Record<string, unknown>,
                        scoreThresholds,
                      )
                        ? "border-destructive/30 bg-destructive/10"
                        : "bg-muted/30"
                    }`}
                  >
                    <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1.5">
                      ارزیابی انتخاب‌شده:
                      {isCriticalEvaluation(
                        selectedEvaluation as unknown as Record<string, unknown>,
                        scoreThresholds,
                      ) && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                          بحرانی
                        </span>
                      )}
                    </p>
                    <SelectedEvaluationPreview ev={selectedEvaluation} />
                  </div>
                )}
              </div>
              )}
              {selectableEvaluations.length > 0 && (
                <>
              <div className="space-y-2">
                <Label htmlFor="objection-message">متن اعتراض</Label>
                <Textarea
                  id="objection-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="دلیل اعتراض خود را با جزئیات بنویسید..."
                  rows={5}
                  className="resize-y min-h-[120px]"
                  required
                />
                <p className="text-xs text-muted-foreground">حداقل ۱۰ کاراکتر</p>
              </div>
              <Button type="submit" disabled={submitMutation.isPending} className="gap-2">
                {submitMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
                ارسال اعتراض
              </Button>
                </>
              )}
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">اعتراض‌های ثبت‌شده</CardTitle>
          <CardDescription>
            {toPersianDigits(filteredObjections.length)} از {toPersianDigits(objectionsTotal)}{" "}
            مورد — تأیید: {toPersianDigits(statusCounts.approved)} · رد:{" "}
            {toPersianDigits(statusCounts.rejected)} · در انتظار:{" "}
            {toPersianDigits(statusCounts.pending)}
          </CardDescription>
        </CardHeader>
        <Separator />
        <CardContent className="pt-4 space-y-4">
          {(objectionsTotal > 0 ||
            filteredObjections.length > 0 ||
            qcStatusFilter !== "all" ||
            chatIdSearch.trim() ||
            dateFrom ||
            dateTo) && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="agent-qc-filter" className="text-xs text-muted-foreground">
                  وضعیت QC
                </Label>
                <SearchableSelect
                  id="agent-qc-filter"
                  value={qcStatusFilter}
                  onValueChange={(v) => setQcStatusFilter(v as QcStatusFilter)}
                  options={QC_STATUS_FILTER_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.label,
                  }))}
                  className="w-full"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="agent-chat-search" className="text-xs text-muted-foreground">
                  جستجوی شناسه چت
                </Label>
                <div className="relative">
                  <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                  <input
                    id="agent-chat-search"
                    value={chatIdSearch}
                    onChange={(e) => setChatIdSearch(e.target.value)}
                    placeholder="شناسه چت..."
                    className="w-full h-9 pr-8 pl-3 rounded-md border border-input bg-background text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                    dir="ltr"
                  />
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                <Label className="text-xs text-muted-foreground">بازه تاریخ ثبت اعتراض</Label>
                <div className="flex items-center gap-2">
                  <JalaliDateRangePicker
                    from={dateFrom}
                    to={dateTo}
                    onChange={(from, to) => {
                      setDateFrom(from);
                      setDateTo(to);
                    }}
                    className="flex-1"
                  />
                  {(dateFrom || dateTo) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="shrink-0 h-9 text-xs"
                      onClick={() => {
                        setDateFrom("");
                        setDateTo("");
                      }}
                    >
                      پاک کردن
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {objLoading ? (
            <DataLoading />
          ) : isError ? (
            <DataError onRetry={() => void refetch()} />
          ) : filteredObjections.length === 0 ? (
            <DataEmpty
              icon={<MessageSquareWarning className="size-5 text-muted-foreground" />}
              message={objectionFilterEmptyMessage({
                qcStatus: qcStatusFilter,
                chatIdContains: chatIdSearch,
                dateFrom,
                dateTo,
              })}
              hint="فیلترها را تغییر دهید، صفحه بعد را ببینید، یا اعتراض جدید ثبت کنید."
            />
          ) : (
            <>
              <div className="rounded-lg border overflow-x-auto">
                <Table dir="rtl" className="min-w-[760px]">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      {TABLE_COLS.map((col) => (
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
                    {filteredObjections.map((o) => {
                      const critical =
                        o.final_score != null && isCriticalScore(o.final_score, scoreThresholds);
                      return (
                      <TableRow
                        key={o.id}
                        className={critical ? criticalEvaluationRowClass() : "hover:bg-muted/40"}
                      >
                        <TableCell className="text-right align-middle">
                          <EvaluationDbIdCell id={o.evaluation_id} compact />
                        </TableCell>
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
                        <TableCell className="text-right align-middle text-muted-foreground">
                          {formatJalaliDate(o.created_at.slice(0, 10))}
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
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1"
                            onClick={() => {
                              setSelectedObjection(o);
                              void apiGet<EvaluationObjection>(`/api/objections/${o.id}`)
                                .then(setSelectedObjection)
                                .catch(() => undefined);
                            }}
                          >
                            <Eye className="size-3.5 shrink-0" />
                            جزئیات
                          </Button>
                        </TableCell>
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-muted-foreground">
                    صفحه {toPersianDigits(listPage)} از {toPersianDigits(totalPages)} ·{" "}
                    {toPersianDigits(objectionsTotal)} مورد
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-8"
                      disabled={listPage <= 1}
                      onClick={() => setListPage((p) => Math.max(1, p - 1))}
                      aria-label="صفحه قبل"
                    >
                      <ChevronRight className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-8"
                      disabled={listPage >= totalPages}
                      onClick={() => setListPage((p) => Math.min(totalPages, p + 1))}
                      aria-label="صفحه بعد"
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

      <ObjectionDetailDialog
        objection={selectedObjection}
        onClose={() => setSelectedObjection(null)}
        onObjectionUpdate={setSelectedObjection}
      />
    </div>
  );
}
