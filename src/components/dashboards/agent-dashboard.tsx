import { useMemo } from "react";
import { apiGet } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { useDashboardDateRange } from "@/contexts/dashboard-date-range-context";
import { KpiCard, SectionCard } from "@/components/dashboard-ui";
import { MotionStagger } from "@/components/motion/primitives";
import { DataLoading, DataError, DataEmpty } from "@/components/data-state";
import { Award, Star, ClipboardList, TrendingUp, ClipboardCheck } from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
} from "recharts";
import {
  buildLastNDaysWithDataKeys,
  getDateKeyFromValue,
  isDateKeyInRange,
} from "@/lib/dashboard-date-range";
import { buildAgentEvaluationsQuery, dashboardPresetToEvalParams } from "@/lib/agent-evaluations-query";
import { dashboardQueryCacheOptions } from "@/lib/dashboard-query-cache";
import { useScoreThresholds } from "@/hooks/use-score-thresholds";
import {
  criticalEvaluationRowClass,
  criticalEvaluationScoreClass,
  isCriticalEvaluation,
} from "@/lib/evaluation-score";
import { toPersianDigits, formatJalaliDate } from "@/lib/persian";
import { EVAL_CATEGORIES } from "@/lib/eval-categories";
import { EVAL_CONVERSATION_DATE_LABEL } from "@/lib/evaluation-date-labels";

function hasAgentFeedback(notes: unknown): boolean {
  return typeof notes === "string" && notes.trim().length > 0;
}

function FeedbackBadge({ notes }: { notes: unknown }) {
  return hasAgentFeedback(notes) ? (
    <span className="inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
      دارد
    </span>
  ) : (
    <span className="text-[11px] text-muted-foreground">ندارد</span>
  );
}

type AgentEvaluation = Record<string, unknown>;

const AGENT_TREND_MAX_DAYS = 20;

export function AgentDashboard({ userId }: { userId: string }) {
  const { preset, startKey, endKey, label } = useDashboardDateRange();
  const scoreThresholds = useScoreThresholds();

  const { data, isLoading, isError, refetch } = useApiQuery({
    queryKey: ["agent-dashboard", userId, preset, startKey, endKey],
    enabled: !!userId,
    queryFn: async () => {
      const qs = buildAgentEvaluationsQuery({
        view: "dashboard",
        ...dashboardPresetToEvalParams(startKey, endKey),
      });
      const rows = await apiGet<AgentEvaluation[]>(`/api/agent-evaluations${qs}`);
      const mine = [...rows].sort((a, b) =>
        String(b.period_date ?? "").localeCompare(String(a.period_date ?? "")),
      );
      return { evaluations: mine };
    },
    ...dashboardQueryCacheOptions,
  });

  const evaluations = data?.evaluations ?? [];

  const rangeEvaluations = useMemo(
    () =>
      evaluations.filter((e) => {
        const key = getDateKeyFromValue(e.period_date);
        return isDateKeyInRange(key, startKey, endKey);
      }),
    [evaluations, startKey, endKey],
  );

  const metrics = useMemo(() => {
    const count = rangeEvaluations.length;
    const avgScore =
      count > 0
        ? rangeEvaluations.reduce((s, e) => s + Number(e.final_score ?? 0), 0) / count
        : 0;

    const latest = rangeEvaluations[0];
    const latestScore = latest ? Number(latest.final_score) : 0;

    const needsReviewCount = rangeEvaluations.filter((e) =>
      isCriticalEvaluation(e, scoreThresholds),
    ).length;

    const dailyMap = new Map<string, { total: number; count: number }>();
    rangeEvaluations.forEach((e) => {
      const key = getDateKeyFromValue(e.period_date);
      const cur = dailyMap.get(key) ?? { total: 0, count: 0 };
      cur.total += Number(e.final_score ?? 0);
      cur.count += 1;
      dailyMap.set(key, cur);
    });

    const trendData = buildLastNDaysWithDataKeys(dailyMap.keys(), AGENT_TREND_MAX_DAYS).map(
      (key) => {
        const row = dailyMap.get(key)!;
        return {
          label: formatJalaliDate(key, "MM/dd"),
          score: Number((row.total / row.count).toFixed(2)),
        };
      },
    );

    const radarData = EVAL_CATEGORIES.map(({ key, label: paramLabel }) => ({
      label: paramLabel,
      avg:
        count > 0
          ? Number(
              (rangeEvaluations.reduce((s, e) => s + Number(e[key] ?? 0), 0) / count).toFixed(1),
            )
          : 0,
    }));

    const trendTitle = `روند امتیاز روزانه · ${label}`;

    return {
      count,
      avgScore,
      latestScore,
      needsReviewCount,
      trendData,
      radarData,
      trendTitle,
      recent: rangeEvaluations.slice(0, 5),
    };
  }, [rangeEvaluations, label, scoreThresholds]);

  if (isLoading) {
    return <DataLoading message="در حال بارگذاری داشبورد شما..." className="py-24" />;
  }

  if (isError) {
    return (
      <DataError
        message="خطا در دریافت اطلاعات داشبورد"
        hint="ارتباط با سرور برقرار نشد. لطفاً اتصال اینترنت یا وضعیت سرور را بررسی کنید."
        onRetry={() => refetch()}
        className="py-24"
      />
    );
  }

  if (evaluations.length === 0) {
    return (
      <DataEmpty
        icon={<ClipboardCheck className="size-5 text-muted-foreground" />}
        message="هنوز ارزیابی‌ای ثبت نشده است"
        hint="پس از اینکه کارشناس QC اولین ارزیابی را ثبت کرد، نمودارها نمایش داده می‌شوند."
        className="py-24"
      />
    );
  }

  if (rangeEvaluations.length === 0) {
    return (
      <DataEmpty
        icon={<ClipboardCheck className="size-5 text-muted-foreground" />}
        message="در این بازه زمانی ارزیابی‌ای ثبت نشده"
        hint="بازهٔ دیگری از فیلتر بالا انتخاب کنید یا «همه» را امتحان کنید."
        className="py-16"
      />
    );
  }

  return (
    <div className="space-y-6">
      <MotionStagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="میانگین امتیاز در بازه"
          value={toPersianDigits(metrics.avgScore.toFixed(1)) + " / ۱۰"}
          icon={Award}
          accent="primary"
        />
        <KpiCard
          title="تعداد ارزیابی‌ها در بازه"
          value={toPersianDigits(metrics.count)}
          icon={ClipboardList}
          accent="mint"
        />
        <KpiCard
          title="آخرین امتیاز"
          value={toPersianDigits(metrics.latestScore.toFixed(1)) + " / ۱۰"}
          icon={Star}
          accent="primary"
        />
        <KpiCard
          title="موارد نیازمند بررسی"
          hint={`هر پارامتری زیر ${toPersianDigits(scoreThresholds.criticalBelow)}`}
          value={toPersianDigits(metrics.needsReviewCount)}
          icon={TrendingUp}
          accent="danger"
        />
      </MotionStagger>

      <MotionStagger className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SectionCard title={metrics.trendTitle} className="lg:col-span-2">
          {metrics.trendData.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              در بازهٔ «{label}» داده‌ای برای نمودار روند وجود ندارد.
            </p>
          ) : (
            <div dir="ltr" className="w-full">
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={metrics.trendData}>
                  <defs>
                    <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#888" }} />
                  <YAxis
                    domain={[0, 10]}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    orientation="left"
                  />
                  <Tooltip
                    formatter={(v: number) => [toPersianDigits(Number(v).toFixed(1)), "امتیاز"]}
                    contentStyle={{ borderRadius: 12, direction: "rtl", fontSize: 12 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="var(--chart-1)"
                    strokeWidth={2.5}
                    fill="url(#ag)"
                    connectNulls
                    dot={{ r: 3, fill: "var(--chart-1)" }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>

        <SectionCard title={`میانگین هر معیار · ${label}`}>
          <ResponsiveContainer width="100%" height={280}>
            <RadarChart data={metrics.radarData} cx="50%" cy="50%" outerRadius={85}>
              <PolarGrid gridType="polygon" stroke="#E5E7EB" />
              <PolarAngleAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "#444", fontFamily: "inherit" }}
              />
              <Radar
                name="شما"
                dataKey="avg"
                stroke="var(--chart-1)"
                fill="var(--chart-1)"
                fillOpacity={0.35}
                dot={{ r: 3, fill: "var(--chart-1)" }}
              />
              <Tooltip
                formatter={(v: number) => [toPersianDigits(v), "میانگین شما"]}
                contentStyle={{ borderRadius: 10, direction: "rtl", fontSize: 12 }}
              />
            </RadarChart>
          </ResponsiveContainer>
          <div className="mt-3 space-y-2">
            {metrics.radarData.map((p) => (
              <div key={p.label} className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground w-24 shrink-0">{p.label}</span>
                <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${Math.min((p.avg / 10) * 100, 100)}%` }}
                  />
                </div>
                <span className="text-xs font-semibold text-primary w-8 text-left">
                  {toPersianDigits(p.avg.toFixed(1))}
                </span>
              </div>
            ))}
          </div>
        </SectionCard>
      </MotionStagger>

      <MotionStagger>
      <SectionCard title={`آخرین ارزیابی‌های دریافتی · ${label}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-muted-foreground border-b border-border bg-muted/30">
                <th className="py-2.5 px-3 font-medium">{EVAL_CONVERSATION_DATE_LABEL}</th>
                <th className="py-2.5 px-3 font-medium">امتیاز</th>
                <th className="py-2.5 px-3 font-medium text-center">بازخورد</th>
              </tr>
            </thead>
            <tbody>
              {metrics.recent.map((ev) => {
                const critical = isCriticalEvaluation(ev, scoreThresholds);
                return (
                  <tr
                    key={String(ev.id)}
                    className={`border-b border-border/60 transition-colors ${
                      critical ? criticalEvaluationRowClass() : "hover:bg-muted/30"
                    }`}
                  >
                    <td className="py-2.5 px-3 text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{formatJalaliDate(String(ev.period_date))}</span>
                        {critical && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive border border-destructive/25">
                            بحرانی
                          </span>
                        )}
                      </div>
                      <div className="text-[11px]">
                        {ev.period_type === "daily" ? "ارزیابی روزانه" : "ارزیابی هفتگی"}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`text-lg font-bold ${
                          critical ? criticalEvaluationScoreClass() : "text-primary"
                        }`}
                      >
                        {toPersianDigits(Number(ev.final_score).toFixed(1))}
                      </span>
                      <span className="text-xs text-muted-foreground"> / ۱۰</span>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <FeedbackBadge notes={ev.notes} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {metrics.count > 5 && (
          <p className="mt-3 text-xs text-center text-muted-foreground">
            برای مشاهده همه ارزیابی‌ها به بخش «ارزیابی‌های من» بروید
          </p>
        )}
      </SectionCard>
      </MotionStagger>
    </div>
  );
}
