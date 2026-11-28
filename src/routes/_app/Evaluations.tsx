import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { apiGet, apiPut } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { useAuth } from "@/hooks/use-auth";
import { useRequireRole } from "@/hooks/use-require-role";
import { SearchableSelect } from "@/components/searchable-select";
import { SectionCard } from "@/components/dashboard-ui";
import { JalaliDatePicker } from "@/components/jalali-date-picker";
import { Save, Tag } from "lucide-react";
import { toast } from "sonner";
import { toPersianDigits, getTodayLocalDateKey } from "@/lib/persian";
import { EVALUATION_TAGS } from "@/lib/evaluation-tags";
import { CHAT_TOPICS } from "@/lib/chat-topics";
import { EVALUATION_CHANNELS } from "@/lib/evaluation-channels";
import { EVAL_CATEGORIES, EVAL_SCORE_MAX, EVAL_SCORE_MIN, computeFinalScore } from "@/lib/eval-categories";
import { invalidateEvaluationCaches } from "@/lib/invalidate-evaluation-caches";
import { EVAL_CONVERSATION_DATE_LABEL } from "@/lib/evaluation-date-labels";

export const Route = createFileRoute("/_app/Evaluations")({
  component: EvaluationsPageGuard,
});

function EvaluationsPageGuard() {
  const { allowed, loading } = useRequireRole(["manager", "supervisor", "qc_expert"]);
  if (loading || !allowed) return null;
  return <EvaluationsPage />;
}

function EvaluationsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [chatId, setChatId] = useState("");
  const [chatTopic, setChatTopic] = useState("");
  const [contactChannel, setContactChannel] = useState("");
  const [periodDate, setPeriodDate] = useState(() => getTodayLocalDateKey());
  const [scores, setScores] = useState<Record<string, number>>({
    tone: 8,
    empathy_assurance: 8,
    problem_solving: 8,
    clarity: 8,
  });
  const [notes, setNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const { data: agents = [] } = useApiQuery({
    queryKey: ["agents-list"],
    queryFn: async () => apiGet<Array<Record<string, unknown>>>("/api/support-agents"),
  });

  const toggleTag = (tag: string) =>
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );

  const finalScore = computeFinalScore(scores);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!user || !selectedAgent) throw new Error("اطلاعات کافی نیست");
      const payload = {
        agent_id: selectedAgent,
        evaluator_id: user.id,
        chat_id: chatId.trim() || null,
        chat_topic: chatTopic || null,
        contact_channel: contactChannel,
        period_type: "daily",
        period_date: periodDate,
        tone: scores.tone,
        empathy_assurance: scores.empathy_assurance,
        problem_solving: scores.problem_solving,
        clarity: scores.clarity,
        final_score: finalScore,
        tags: selectedTags.length > 0 ? selectedTags : [],
        notes: notes || null,
        internal_notes: internalNotes || null,
      };
      await apiPut("/api/agent-evaluations", payload);
    },
    onSuccess: () => {
      toast.success("ارزیابی با موفقیت ثبت شد");
      invalidateEvaluationCaches(qc);
      // Reset form
      setScores({ tone: 8, empathy_assurance: 8, problem_solving: 8, clarity: 8 });
      setChatId("");
      setChatTopic("");
      setContactChannel("");
      setNotes("");
      setInternalNotes("");
      setSelectedTags([]);
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold mb-1">ثبت ارزیابی کارشناس</h2>
        <p className="text-sm text-muted-foreground">ارزیابی روزانه یا هفتگی کارشناسان پشتیبانی</p>
      </div>

      <div className="space-y-6">
        <SectionCard title="انتخاب کارشناس و دوره">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1.5">کارشناس پشتیبانی</label>
              <SearchableSelect
                value={selectedAgent}
                onValueChange={setSelectedAgent}
                options={[
                  { value: "", label: "انتخاب کنید..." },
                  ...agents.map((a) => ({
                    value: String(a.id),
                    label: String(a.full_name),
                  })),
                ]}
                placeholder="انتخاب کنید..."
                searchPlaceholder="جستجوی کارشناس..."
                triggerClassName="h-10"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">شناسه</label>
              <input
                type="text"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="شناسه"
                className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring font-mono"
                dir="ltr"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">{EVAL_CONVERSATION_DATE_LABEL}</label>
              <JalaliDatePicker
                value={periodDate}
                onChange={setPeriodDate}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1.5">کانال ارتباطی</label>
              <SearchableSelect
                value={contactChannel}
                onValueChange={setContactChannel}
                options={[
                  { value: "", label: "انتخاب کنید..." },
                  ...EVALUATION_CHANNELS.map((ch) => ({ value: ch, label: ch })),
                ]}
                placeholder="انتخاب کنید..."
                searchable={false}
                triggerClassName="h-10"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">موضوع چت (کتگوری)</label>
              <SearchableSelect
                value={chatTopic}
                onValueChange={setChatTopic}
                options={[
                  { value: "", label: "انتخاب موضوع..." },
                  ...CHAT_TOPICS.map((topic) => ({ value: topic, label: topic })),
                ]}
                placeholder="انتخاب موضوع..."
                searchPlaceholder="جستجوی موضوع..."
                triggerClassName="h-10"
              />
            </div>
          </div>
        </SectionCard>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SectionCard title="امتیازدهی">
            <div className="space-y-4">
              {EVAL_CATEGORIES.map((cat) => (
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
            </div>
          </SectionCard>

          <SectionCard title="تگ‌های ارزیابی">
            <p className="text-xs text-muted-foreground mb-3">
              موارد مشکل‌دار را انتخاب کنید (می‌توان چند تگ انتخاب کرد)
            </p>
            <div className="flex flex-wrap gap-2">
              {EVALUATION_TAGS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      active
                        ? "bg-destructive/10 border-destructive text-destructive"
                        : "bg-muted border-transparent text-muted-foreground hover:border-muted-foreground/40"
                    }`}
                  >
                    <Tag className="size-3" />
                    {tag}
                  </button>
                );
              })}
            </div>
            {selectedTags.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                {toPersianDigits(selectedTags.length)} تگ انتخاب شده
              </p>
            )}
          </SectionCard>
        </div>

        <SectionCard title="یادداشت‌ها">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1.5">
                بازخورد برای کارشناس (قابل مشاهده)
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="بازخورد سازنده..."
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">
                یادداشت داخلی (فقط QC و مدیر)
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

        <SectionCard title="امتیاز نهایی و ثبت">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4 rounded-lg bg-secondary px-6 py-4 sm:min-w-[200px]">
              <div className="text-center sm:text-start flex-1">
                <div className="text-xs text-secondary-foreground/70 mb-0.5">امتیاز کل</div>
                <div className="text-3xl sm:text-4xl font-bold text-secondary-foreground tabular-nums">
                  {toPersianDigits(finalScore.toFixed(2))}
                </div>
                <div className="text-xs text-secondary-foreground/70 mt-0.5">از ۱۰</div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground sm:max-w-md order-last sm:order-none">
              پس از تکمیل همهٔ پارامترها، امتیاز نهایی را بررسی کنید و ارزیابی را ثبت کنید.
            </p>
            <button
              type="button"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || !selectedAgent || !contactChannel}
              className="w-full sm:w-auto sm:min-w-[200px] shrink-0 gradient-primary text-white rounded-lg py-2.5 px-8 font-medium text-sm flex items-center justify-center gap-2 disabled:opacity-60 shadow-soft"
            >
              <Save className="size-4" />
              {saveMutation.isPending ? "در حال ثبت..." : "ثبت ارزیابی"}
            </button>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
