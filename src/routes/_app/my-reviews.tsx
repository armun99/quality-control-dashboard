import { createFileRoute } from "@tanstack/react-router";
import { apiGet } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { useAuth } from "@/hooks/use-auth";
import { useScoreThresholds } from "@/hooks/use-score-thresholds";
import { SectionCard, StatusBadge } from "@/components/dashboard-ui";
import { DataLoading, DataError, DataEmpty } from "@/components/data-state";
import { Inbox } from "lucide-react";
import { toPersianDigits, formatJalaliDate, STATUS_LABELS } from "@/lib/persian";
import {
  criticalEvaluationScoreClass,
  criticalEvaluationSurfaceClass,
  isCriticalEvaluation,
} from "@/lib/evaluation-score";

export const Route = createFileRoute("/_app/my-reviews")({
  component: MyReviewsPage,
});

function MyReviewsPage() {
  const { user } = useAuth();
  const scoreThresholds = useScoreThresholds();
  const {
    data: reviews = [],
    isLoading,
    isError,
    refetch,
  } = useApiQuery({
    queryKey: ["my-reviews", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const rows = await apiGet<Array<Record<string, unknown>>>("/api/reviews");
      return rows
        .filter((r) => r.agent_id === user!.id)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold mb-1">بررسی‌های من</h2>
        <p className="text-sm text-muted-foreground">تاریخچه بازخوردهای دریافتی شما</p>
      </div>

      <SectionCard title={`همه بررسی‌ها (${toPersianDigits(reviews.length)})`}>
        {isLoading ? (
          <DataLoading message="در حال بارگذاری بررسی‌های شما..." />
        ) : isError ? (
          <DataError
            message="خطا در دریافت بررسی‌ها"
            hint="ارتباط با سرور برقرار نشد. لطفاً اتصال اینترنت یا وضعیت سرور را بررسی کنید."
            onRetry={() => refetch()}
          />
        ) : reviews.length === 0 ? (
          <DataEmpty
            icon={<Inbox className="size-5 text-muted-foreground" />}
            message="هنوز بررسی‌ای ثبت نشده است"
            hint="پس از ثبت اولین بررسی توسط QC، نتایج آن در این صفحه نمایش داده می‌شود."
          />
        ) : (
          <div className="space-y-4">
            {reviews.map((r) => {
              const critical =
                r.status === "critical" || isCriticalEvaluation(r, scoreThresholds);
              const variant =
                r.status === "approved"
                  ? "success"
                  : r.status === "warning"
                    ? "warning"
                    : r.status === "critical" || critical
                      ? "danger"
                      : "info";
              return (
                <div
                  key={String(r.id)}
                  className={`rounded-xl border p-5 ${
                    critical ? criticalEvaluationSurfaceClass() : "border-border bg-card"
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`text-3xl font-bold ${
                          critical ? criticalEvaluationScoreClass() : "text-primary"
                        }`}
                      >
                        {toPersianDigits(Number(r.final_score).toFixed(1))}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge variant={variant}>
                            {STATUS_LABELS[r.status as keyof typeof STATUS_LABELS]}
                          </StatusBadge>
                          {critical && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                              بحرانی
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {formatJalaliDate(r.created_at)}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
                    {[
                      { k: "tone", l: "لحن" },
                      { k: "empathy_assurance", l: "همدلی و ایجاد اطمینان" },
                      { k: "problem_solving", l: "تشخیص و حل مسئله" },
                      { k: "clarity", l: "وضوح و شفافیت" },
                    ].map((c) => {
                      const score = Number(r[c.k as keyof typeof r]);
                      const paramCritical = score < scoreThresholds.criticalBelow;
                      return (
                        <div
                          key={c.k}
                          className={`rounded-lg p-2 text-center ${
                            paramCritical
                              ? "bg-destructive/10 border border-destructive/25"
                              : "bg-muted/50"
                          }`}
                        >
                          <div className="text-xs text-muted-foreground">{c.l}</div>
                          <div
                            className={`font-bold ${
                              paramCritical ? criticalEvaluationScoreClass() : "text-foreground"
                            }`}
                          >
                            {toPersianDigits(score)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {r.qc_notes ? (
                    <div className="text-sm bg-secondary/40 rounded-lg p-3">
                      <div className="text-xs font-medium text-secondary-foreground mb-1">
                        نظر ارزیاب:
                      </div>
                      {String(r.qc_notes)}
                    </div>
                  ) : null}
                  {r.improvement_suggestions ? (
                    <div className="text-sm bg-primary/5 rounded-lg p-3 mt-2">
                      <div className="text-xs font-medium text-primary mb-1">پیشنهاد بهبود:</div>
                      {String(r.improvement_suggestions)}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
