import { apiGet } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { KpiCard, SectionCard } from "@/components/dashboard-ui";
import { MotionStagger } from "@/components/motion/primitives";
import { DataLoading, DataError } from "@/components/data-state";
import { useDashboardDateRange } from "@/contexts/dashboard-date-range-context";
import { buildDashboardApiQuery } from "@/lib/agent-evaluations-query";
import { dashboardQueryCacheOptions } from "@/lib/dashboard-query-cache";
import { useAuth } from "@/hooks/use-auth";
import { Users, ShieldCheck, Award, AlertTriangle } from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
} from "recharts";
import { toPersianDigits, formatJalaliDate } from "@/lib/persian";

type ManagerDashboardPayload = {
  supportAgentsCount: number;
  metrics: {
    avgScore: number;
    lowScoreEvaluationsCount: number;
    reviewsInRangeCount: number;
    hasRangeRows: boolean;
    trendData: Array<{ key: string; score: number; reviews: number }>;
    ranking: Array<{ name: string; score: number }>;
    paramBreakdown: Array<{ label: string; avg: number }>;
    qcStats: Array<{
      id: string;
      name: string;
      windowCount: number;
      totalCount: number;
      windowAvg: number;
      lastActivity: string | null;
    }>;
  };
};

export function ManagerDashboard() {
  const { roles } = useAuth();
  // QC performance block stays manager-only; supervisors see QC names elsewhere.
  const showQcPerformance = roles.includes("manager");
  const { preset, startKey, endKey } = useDashboardDateRange();
  const { data, isLoading, isError, refetch } = useApiQuery({
    queryKey: ["manager-dashboard", preset, startKey, endKey],
    queryFn: () =>
      apiGet<ManagerDashboardPayload>(
        `/api/dashboard/manager${buildDashboardApiQuery(preset, startKey, endKey)}`,
      ),
    ...dashboardQueryCacheOptions,
  });

  const metrics = data?.metrics;
  const supportAgentsCount = data?.supportAgentsCount ?? 0;

  const trendData =
    metrics?.trendData.map((row) => ({
      ...row,
      label: formatJalaliDate(row.key, "MM/dd"),
    })) ?? [];

  if (isLoading) {
    return (
      <SectionCard title="در حال بارگذاری">
        <DataLoading message="در حال دریافت اطلاعات داشبورد مدیر..." />
      </SectionCard>
    );
  }

  if (isError || !metrics) {
    return (
      <SectionCard title="خطا">
        <DataError
          message="خطا در دریافت اطلاعات داشبورد"
          hint="ارتباط با سرور برقرار نشد. لطفاً اتصال اینترنت یا وضعیت سرور را بررسی کنید."
          onRetry={() => refetch()}
        />
      </SectionCard>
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
          title="کارشناسان پشتیبانی"
          value={supportAgentsCount}
          icon={Users}
          accent="mint"
        />
        <KpiCard
          title="موارد نیازمند بررسی"
          value={metrics.lowScoreEvaluationsCount}
          icon={AlertTriangle}
          accent="danger"
          to="/conversations"
          search={{
            case: "critical",
            preset,
            from: startKey !== "all" ? startKey : undefined,
            to: endKey !== "all" ? endKey : undefined,
            dateBy: "conversation",
          }}
        />
        <KpiCard
          title="بررسی‌ها در بازه"
          value={metrics.reviewsInRangeCount}
          icon={ShieldCheck}
          accent="primary"
        />
      </MotionStagger>
      <MotionStagger className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SectionCard title="تفکیک معیارهای ارزیابی" className="lg:col-span-1">
          <p className="text-xs text-muted-foreground mb-3">میانگین هر پارامتر در بازه (از ۱۰)</p>
          <ResponsiveContainer width="100%" height={260}>
            <RadarChart data={metrics.paramBreakdown} cx="50%" cy="50%" outerRadius={85}>
              <PolarGrid gridType="polygon" stroke="#E5E7EB" />
              <PolarAngleAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: "#555", fontFamily: "inherit" }}
              />
              <Radar
                name="میانگین"
                dataKey="avg"
                stroke="var(--chart-1)"
                fill="var(--chart-1)"
                fillOpacity={0.4}
                dot={{ r: 4, fill: "var(--chart-1)", strokeWidth: 2, stroke: "var(--card)" }}
              />
              <Tooltip
                formatter={(v: number) => [toPersianDigits(v), "میانگین"]}
                contentStyle={{ borderRadius: 10, direction: "rtl", fontSize: 12 }}
              />
            </RadarChart>
          </ResponsiveContainer>
        </SectionCard>
        <SectionCard title="روند عملکرد تیم" className="lg:col-span-2">
          <div dir="ltr" className="w-full">
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  orientation="left"
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid var(--border)",
                    direction: "rtl",
                  }}
                  formatter={(v: number, _name: string, p) => [
                    toPersianDigits(Number(v).toFixed(2)),
                    `میانگین روزانه (${toPersianDigits((p?.payload?.reviews ?? 0) as number)} بررسی)`,
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  fill="url(#sg)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </MotionStagger>

      <MotionStagger className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SectionCard title="جزئیات معیارها در بازه" className="lg:col-span-1">
          <div className="space-y-3 pt-1">
            {metrics.paramBreakdown.map((p) => (
              <div key={p.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground">{p.label}</span>
                  <span className="font-semibold text-foreground">
                    {toPersianDigits(p.avg.toFixed(1))}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${Math.min((p.avg / 10) * 100, 100)}%` }}
                  />
                </div>
              </div>
            ))}
            {!metrics.hasRangeRows && (
              <p className="text-xs text-muted-foreground text-center py-8">
                داده‌ای برای بازه انتخاب‌شده ثبت نشده
              </p>
            )}
          </div>
        </SectionCard>
        <SectionCard title="رتبه‌بندی کارشناسان برتر پشتیبانی" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart
              data={metrics.ranking}
              layout="vertical"
              margin={{ top: 8, right: 32, bottom: 8, left: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                type="number"
                domain={[0, 10]}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                dataKey="name"
                type="category"
                tick={{ fontSize: 11, fill: "var(--foreground)" }}
                width={140}
                orientation="right"
              />
              <Tooltip
                formatter={(v: number) => toPersianDigits(v)}
                contentStyle={{ borderRadius: 12, direction: "rtl" }}
                cursor={false}
              />
              <Bar dataKey="score" fill="var(--chart-1)" radius={[0, 8, 8, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </SectionCard>
      </MotionStagger>

      {showQcPerformance && (
        <MotionStagger>
          <SectionCard title="عملکرد کارشناسان QC">
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-lg border border-border/70">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40">
                    <tr className="text-right text-muted-foreground border-b border-border">
                      <th className="py-2.5 px-3 font-medium">کارشناس QC</th>
                      <th className="py-2.5 px-3 font-medium">ثبت در بازه</th>
                      <th className="py-2.5 px-3 font-medium">کل ثبت‌ها</th>
                      <th className="py-2.5 px-3 font-medium">میانگین امتیاز داده شده</th>
                      <th className="py-2.5 px-3 font-medium">آخرین ثبت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.qcStats.map((qc) => (
                      <tr key={qc.id} className="border-b border-border/60 hover:bg-muted/20">
                        <td className="py-2.5 px-3 font-medium">{qc.name}</td>
                        <td className="py-2.5 px-3">{toPersianDigits(qc.windowCount)}</td>
                        <td className="py-2.5 px-3">{toPersianDigits(qc.totalCount)}</td>
                        <td className="py-2.5 px-3">
                          {qc.windowCount > 0 ? toPersianDigits(qc.windowAvg.toFixed(1)) : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-muted-foreground">
                          {qc.lastActivity ? formatJalaliDate(String(qc.lastActivity)) : "—"}
                        </td>
                      </tr>
                    ))}
                    {metrics.qcStats.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-5 text-center text-muted-foreground">
                          هنوز کارشناس QC با نقش فعال ثبت نشده است
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </SectionCard>
        </MotionStagger>
      )}
    </div>
  );
}
