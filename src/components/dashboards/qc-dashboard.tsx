import { Link } from "@tanstack/react-router";

import { apiGet } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { KpiCard, SectionCard, StatusBadge } from "@/components/dashboard-ui";
import { MotionStagger } from "@/components/motion/primitives";
import { DataLoading, DataError } from "@/components/data-state";
import { useDashboardDateRange } from "@/contexts/dashboard-date-range-context";
import { buildDashboardApiQuery } from "@/lib/agent-evaluations-query";
import { dashboardQueryCacheOptions } from "@/lib/dashboard-query-cache";
import { useScoreThresholds } from "@/hooks/use-score-thresholds";
import { useAuth } from "@/hooks/use-auth";
import { ListChecks, Inbox, AlertTriangle, Award, ArrowLeft } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
} from "recharts";
import { toPersianDigits, formatJalaliDate, STATUS_LABELS, CHANNEL_LABELS } from "@/lib/persian";

type QcDashboardPayload = {
  pending: number;
  avgScoreGiven: number;
  critical: number;
  reviewsInRange: number;
  dailyData: Array<{ dateKey: string; avgScore: number; evaluations: number }>;
  distData: Array<{ label: string; count: number }>;
  pendingQueue: Array<Record<string, unknown>>;
  profiles: Array<{ id: string; full_name: string }>;
};

export function QcDashboard() {
  const { preset, startKey, endKey } = useDashboardDateRange();
  const scoreThresholds = useScoreThresholds();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useApiQuery({
    queryKey: ["qc-dashboard", preset, startKey, endKey],
    queryFn: () =>
      apiGet<QcDashboardPayload>(
        `/api/dashboard/qc${buildDashboardApiQuery(preset, startKey, endKey)}`,
      ),
    ...dashboardQueryCacheOptions,
  });

  const profileMap = new Map(
    (data?.profiles ?? []).map((p) => [String(p.id), String(p.full_name)]),
  );
  const pendingQueue = data?.pendingQueue ?? [];

  const dailyData =
    data?.dailyData.map((row) => ({
      ...row,
      label: formatJalaliDate(row.dateKey, "MM/dd"),
    })) ?? [];

  if (isLoading) {
    return (
      <SectionCard title="در حال بارگذاری">
        <DataLoading message="در حال دریافت اطلاعات داشبورد..." />
      </SectionCard>
    );
  }

  if (isError || !data) {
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
          title="در انتظار بررسی"
          hint="اعتراض‌های در انتظار پاسخ QC"
          value={data.pending}
          icon={Inbox}
          accent="warning"
        />
        <KpiCard
          title="میانگین نمرات داده شده"
          hint="میانگین امتیاز ارزیابی‌های ثبت‌شده توسط شما در بازه"
          value={toPersianDigits(data.avgScoreGiven.toFixed(1)) + " / ۱۰"}
          icon={Award}
          accent="primary"
        />
        <KpiCard
          title="موارد بحرانی"
          hint={`هر پارامتری زیر ${toPersianDigits(scoreThresholds.criticalBelow)} · کلیک برای مشاهده`}
          value={data.critical}
          icon={AlertTriangle}
          accent="danger"
          to="/conversations"
          search={{
            case: "critical",
            preset,
            from: startKey !== "all" ? startKey : undefined,
            to: endKey !== "all" ? endKey : undefined,
            dateBy: "conversation",
            qc: user?.id,
          }}
        />
        <KpiCard
          title="بررسی‌ها در بازه"
          hint="ارزیابی‌های ثبت‌شده توسط شما"
          value={data.reviewsInRange}
          icon={ListChecks}
          accent="mint"
        />
      </MotionStagger>

      <MotionStagger className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="میانگین امتیاز روزانه">
          <div dir="ltr" className="w-full">
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} />
                <YAxis
                  domain={[0, 10]}
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  orientation="left"
                />
                <Tooltip
                  formatter={(v: number, _name: string, p) => [
                    toPersianDigits(Number(v).toFixed(2)),
                    `میانگین (${toPersianDigits((p?.payload?.evaluations ?? 0) as number)} ارزیابی)`,
                  ]}
                  labelFormatter={(
                    _label: string,
                    items: Array<{ payload?: { dateKey?: string } }>,
                  ) =>
                    items?.[0]?.payload?.dateKey ? formatJalaliDate(items[0].payload.dateKey) : ""
                  }
                  contentStyle={{ borderRadius: 12, direction: "rtl" }}
                />
                <Line
                  type="monotone"
                  dataKey="avgScore"
                  stroke="var(--chart-1)"
                  strokeWidth={3}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="توزیع امتیازات">
          <div dir="ltr" className="w-full">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data.distData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  orientation="left"
                />
                <Tooltip
                  formatter={(v: number) => toPersianDigits(v)}
                  contentStyle={{ borderRadius: 12, direction: "rtl" }}
                />
                <Bar dataKey="count" fill="var(--chart-1)" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </MotionStagger>

      <MotionStagger>
      <SectionCard
        title="مکالمات در انتظار بررسی"
        action={
          <Link
            to="/conversations"
            className="text-sm text-primary hover:underline flex items-center gap-1"
          >
            مشاهده همه <ArrowLeft className="size-3.5" />
          </Link>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-muted-foreground border-b border-border">
                <th className="py-3 px-2 font-medium">مشتری</th>
                <th className="py-3 px-2 font-medium">کارشناس</th>
                <th className="py-3 px-2 font-medium">کانال</th>
                <th className="py-3 px-2 font-medium">تاریخ</th>
                <th className="py-3 px-2 font-medium">وضعیت</th>
                <th className="py-3 px-2 font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {pendingQueue.map((c) => {
                const agent = profileMap.get(String(c.agent_id));
                const status = String(c.status);
                const variant =
                  status === "pending" ? "warning" : status === "reviewed" ? "success" : "info";
                return (
                  <tr key={String(c.id)} className="border-b border-border/60 hover:bg-muted/40">
                    <td className="py-3 px-2 font-medium">{String(c.customer_name)}</td>
                    <td className="py-3 px-2">{agent ?? "—"}</td>
                    <td className="py-3 px-2">
                      <StatusBadge variant="muted">
                        {CHANNEL_LABELS[String(c.channel) as keyof typeof CHANNEL_LABELS]}
                      </StatusBadge>
                    </td>
                    <td className="py-3 px-2 text-muted-foreground">
                      {formatJalaliDate(String(c.started_at))}
                    </td>
                    <td className="py-3 px-2">
                      <StatusBadge variant={variant}>
                        {STATUS_LABELS[status as keyof typeof STATUS_LABELS]}
                      </StatusBadge>
                    </td>
                    <td className="py-3 px-2">
                      <Link
                        to="/conversations/$id"
                        params={{ id: String(c.id) }}
                        className="text-primary text-xs font-medium hover:underline"
                      >
                        بررسی
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {pendingQueue.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    مکالمه‌ای موجود نیست
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
      </MotionStagger>
    </div>
  );
}
