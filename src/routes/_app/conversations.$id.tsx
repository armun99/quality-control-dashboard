import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPut } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { SearchableSelect } from "@/components/searchable-select";
import { SectionCard, StatusBadge } from "@/components/dashboard-ui";
import { ArrowRight, MessageCircle, User as UserIcon, Calendar, Send, Save } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import {
  formatJalaliDateTime,
  toPersianDigits,
  CHANNEL_LABELS,
  STATUS_LABELS,
} from "@/lib/persian";
import { EVAL_CATEGORIES, EVAL_SCORE_MAX, EVAL_SCORE_MIN, computeFinalScore } from "@/lib/eval-categories";

export const Route = createFileRoute("/_app/conversations/$id")({
  component: ConversationDetail,
});

const CATEGORIES = EVAL_CATEGORIES;

function ConversationDetail() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();

  const [scores, setScores] = useState<Record<string, number>>({
    tone: 8,
    empathy_assurance: 8,
    problem_solving: 8,
    clarity: 8,
  });
  const [status, setStatus] = useState<"approved" | "warning" | "critical" | "needs_training">(
    "approved",
  );
  const [qcNotes, setQcNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [improvement, setImprovement] = useState("");

  const { data } = useApiQuery({
    queryKey: ["conversation", id],
    queryFn: async () =>
      apiGet<{
        conv: Record<string, unknown> | null;
        agent: Record<string, unknown> | null;
        existingReview: Record<string, unknown> | null;
      }>(`/api/conversations/${id}`),
  });

  const conv = data?.conv;
  const agent = data?.agent;
  const existing = data?.existingReview;

  useEffect(() => {
    const ex = existing;
    if (!ex) return;
    setScores({
      tone: Number(ex.tone ?? 8),
      empathy_assurance: Number(ex.empathy_assurance ?? 8),
      problem_solving: Number(ex.problem_solving ?? 8),
      clarity: Number(ex.clarity ?? 8),
    });
    setStatus((ex.status as typeof status) ?? "approved");
    setQcNotes(String(ex.qc_notes ?? ""));
    setInternalNotes(String(ex.internal_notes ?? ""));
    setImprovement(String(ex.improvement_suggestions ?? ""));
  }, [existing]);

  const finalScore = computeFinalScore(scores);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!user || !conv) throw new Error("اطلاعات کافی نیست");
      const payload = {
        conversation_id: conv.id,
        reviewer_id: user.id,
        agent_id: conv.agent_id,
        tone: scores.tone,
        empathy_assurance: scores.empathy_assurance,
        problem_solving: scores.problem_solving,
        clarity: scores.clarity,
        final_score: finalScore,
        status,
        qc_notes: qcNotes || null,
        internal_notes: internalNotes || null,
        improvement_suggestions: improvement || null,
      };
      await apiPut("/api/reviews", payload);
    },
    onSuccess: () => {
      toast.success("بررسی با موفقیت ذخیره شد");
      qc.invalidateQueries();
      navigate({ to: "/conversations" });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  if (!conv) {
    return <div className="text-center py-20 text-muted-foreground">در حال بارگذاری...</div>;
  }

  const transcript = (conv.transcript as Array<{ role: string; text: string }>) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            to="/conversations"
            className="size-9 rounded-lg bg-card border border-border grid place-items-center hover:bg-muted"
          >
            <ArrowRight className="size-4" />
          </Link>
          <div>
            <h2 className="text-xl font-bold">جزئیات مکالمه</h2>
            <p className="text-xs text-muted-foreground">{conv.subject ?? "بدون موضوع"}</p>
          </div>
        </div>
        <StatusBadge variant={conv.status === "pending" ? "warning" : "success"}>
          {STATUS_LABELS[conv.status as keyof typeof STATUS_LABELS]}
        </StatusBadge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Transcript */}
        <div className="lg:col-span-2 space-y-6">
          <SectionCard title="متن مکالمه">
            <div className="space-y-3 max-h-[500px] overflow-y-auto scrollbar-thin pr-1">
              {transcript.map((m, i) => (
                <div
                  key={i}
                  className={`flex ${m.role === "agent" ? "justify-start" : "justify-end"}`}
                >
                  <div
                    className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm ${
                      m.role === "agent"
                        ? "bg-primary text-primary-foreground rounded-bl-sm"
                        : "bg-muted text-foreground rounded-br-sm"
                    }`}
                  >
                    <div className="text-[10px] opacity-70 mb-0.5">
                      {m.role === "agent" ? "کارشناس" : "مشتری"}
                    </div>
                    {m.text}
                  </div>
                </div>
              ))}
              {transcript.length === 0 && (
                <p className="text-center text-muted-foreground py-8 text-sm">پیامی موجود نیست</p>
              )}
            </div>
          </SectionCard>

          <SectionCard title="یادداشت‌های ارزیاب">
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">
                  نظر کنترل کیفیت (قابل مشاهده برای کارشناس)
                </label>
                <textarea
                  value={qcNotes}
                  onChange={(e) => setQcNotes(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="بازخورد سازنده برای کارشناس..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">پیشنهاد بهبود</label>
                <textarea
                  value={improvement}
                  onChange={(e) => setImprovement(e.target.value)}
                  rows={2}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="چگونه می‌توان بهبود داد؟"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">
                  یادداشت داخلی (فقط مدیر و QC)
                </label>
                <textarea
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  rows={2}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="یادداشت‌های داخلی..."
                />
              </div>
            </div>
          </SectionCard>
        </div>

        {/* Right column: info + scoring */}
        <div className="space-y-6">
          <SectionCard title="اطلاعات مکالمه">
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-3">
                <UserIcon className="size-4 text-muted-foreground" />
                <div>
                  <div className="text-xs text-muted-foreground">مشتری</div>
                  <div className="font-medium">{conv.customer_name}</div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <UserIcon className="size-4 text-muted-foreground" />
                <div>
                  <div className="text-xs text-muted-foreground">کارشناس</div>
                  <div className="font-medium">{agent?.full_name ?? "—"}</div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <MessageCircle className="size-4 text-muted-foreground" />
                <div>
                  <div className="text-xs text-muted-foreground">کانال</div>
                  <div className="font-medium">
                    {CHANNEL_LABELS[conv.channel as keyof typeof CHANNEL_LABELS]}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Calendar className="size-4 text-muted-foreground" />
                <div>
                  <div className="text-xs text-muted-foreground">تاریخ شروع</div>
                  <div className="font-medium">{formatJalaliDateTime(conv.started_at)}</div>
                </div>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="ارزیابی کیفیت">
            <div className="space-y-4">
              {CATEGORIES.map((cat) => (
                <div key={cat.key}>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-sm font-medium">{cat.label}</label>
                    <span className="text-sm font-bold text-primary">
                      {toPersianDigits(scores[cat.key])}/۱۰
                    </span>
                  </div>
                  <input
                    type="range"
                    min={EVAL_SCORE_MIN}
                    max={EVAL_SCORE_MAX}
                    value={scores[cat.key]}
                    onChange={(e) => setScores({ ...scores, [cat.key]: Number(e.target.value) })}
                    className="w-full accent-primary"
                  />
                </div>
              ))}

              <div className="pt-2 border-t border-border">
                <label className="block text-sm font-medium mb-1.5">وضعیت نهایی</label>
                <SearchableSelect
                  value={status}
                  onValueChange={(value) => setStatus(value as typeof status)}
                  options={[
                    { value: "approved", label: "تایید شده" },
                    { value: "warning", label: "هشدار" },
                    { value: "critical", label: "بحرانی" },
                    { value: "needs_training", label: "نیاز به آموزش" },
                  ]}
                  placeholder="وضعیت"
                  searchable={false}
                />
              </div>

              <div className="rounded-lg bg-secondary p-4 text-center">
                <div className="text-xs text-secondary-foreground/70 mb-1">امتیاز نهایی</div>
                <div className="text-3xl font-bold text-secondary-foreground">
                  {toPersianDigits(finalScore.toFixed(2))} / ۱۰
                </div>
              </div>

              <button
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending}
                className="w-full gradient-primary text-white rounded-lg py-2.5 font-medium text-sm flex items-center justify-center gap-2 disabled:opacity-60 shadow-soft"
              >
                {existing ? <Save className="size-4" /> : <Send className="size-4" />}
                {existing ? "بروزرسانی بررسی" : "ثبت بررسی نهایی"}
              </button>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
