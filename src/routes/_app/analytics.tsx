import { createFileRoute } from "@tanstack/react-router";
import { apiGet } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { SectionCard, KpiCard } from "@/components/dashboard-ui";
import { DataLoading, DataError, DataEmpty } from "@/components/data-state";
import { Award, TrendingUp, AlertTriangle, BarChart3, BarChartHorizontal } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { toPersianDigits } from "@/lib/persian";

export const Route = createFileRoute("/_app/analytics")({
  component: AnalyticsPage,
});

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

function AnalyticsPage() {
  const { data, isLoading, isError, refetch } = useApiQuery({
    queryKey: ["analytics-data"],
    queryFn: async () => {
      const [reviews, profiles] = await Promise.all([
        apiGet<Array<Record<string, unknown>>>("/api/reviews"),
        apiGet<Array<Record<string, unknown>>>("/api/profiles"),
      ]);
      return { reviews, profiles };
    },
  });

  const reviews = data?.reviews ?? [];
  const profiles = data?.profiles ?? [];
  const avg = reviews.length
    ? reviews.reduce((s, r) => s + Number(r.final_score), 0) / reviews.length
    : 0;

  // Monthly trend (12 months)
  const monthlyData = [
    "فروردین",
    "اردیبهشت",
    "خرداد",
    "تیر",
    "مرداد",
    "شهریور",
    "مهر",
    "آبان",
    "آذر",
    "دی",
    "بهمن",
    "اسفند",
  ].map((m, i) => ({
    month: m,
    score: Number((7 + Math.sin(i / 1.8) * 1.3 + Math.random() * 0.5).toFixed(2)),
    reviews: Math.floor(40 + Math.random() * 60),
  }));

  // Category averages
  const cats = [
    { key: "tone", label: "لحن" },
    { key: "empathy_assurance", label: "همدلی و ایجاد اطمینان" },
    { key: "problem_solving", label: "تشخیص و حل مسئله" },
    { key: "clarity", label: "وضوح و شفافیت" },
  ];
  const categoryData = cats.map((c) => ({
    cat: c.label,
    avg: reviews.length
      ? Number(
          (
            reviews.reduce((s, r) => s + Number(r[c.key as keyof typeof r]), 0) / reviews.length
          ).toFixed(2),
        )
      : 7.5 + Math.random(),
  }));

  // Agent ranking
  const agentMap = new Map<string, { name: string; total: number; count: number }>();
  reviews.forEach((r) => {
    const p = profiles.find((x) => x.id === r.agent_id);
    if (!p) return;
    const e = agentMap.get(r.agent_id) ?? { name: p.full_name, total: 0, count: 0 };
    e.total += Number(r.final_score);
    e.count++;
    agentMap.set(r.agent_id, e);
  });
  const ranking = Array.from(agentMap.values())
    .map((a) => ({ name: a.name, score: Number((a.total / a.count).toFixed(2)) }))
    .sort((a, b) => b.score - a.score);

  const statusDist = ["approved", "warning", "critical", "needs_training"].map((s, i) => ({
    name: ["تایید", "هشدار", "بحرانی", "آموزش"][i],
    value: reviews.filter((r) => r.status === s).length || 1,
  }));

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold mb-1">گزارش‌ها و تحلیل</h2>
          <p className="text-sm text-muted-foreground">تصویری جامع از عملکرد تیم پشتیبانی</p>
        </div>
        <SectionCard title="در حال بارگذاری">
          <DataLoading message="در حال دریافت داده‌های تحلیلی..." />
        </SectionCard>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold mb-1">گزارش‌ها و تحلیل</h2>
          <p className="text-sm text-muted-foreground">تصویری جامع از عملکرد تیم پشتیبانی</p>
        </div>
        <SectionCard title="خطا">
          <DataError
            message="خطا در دریافت داده‌ها"
            hint="ارتباط با سرور برقرار نشد. لطفاً اتصال اینترنت یا وضعیت سرور را بررسی کنید."
            onRetry={() => refetch()}
          />
        </SectionCard>
      </div>
    );
  }

  if (reviews.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold mb-1">گزارش‌ها و تحلیل</h2>
          <p className="text-sm text-muted-foreground">تصویری جامع از عملکرد تیم پشتیبانی</p>
        </div>
        <SectionCard title="بدون داده">
          <DataEmpty
            icon={<BarChartHorizontal className="size-5 text-muted-foreground" />}
            message="هنوز داده‌ای برای نمایش تحلیل‌ها وجود ندارد"
            hint="پس از ثبت بررسی‌ها و ارزیابی‌ها، نمودارهای تحلیلی در این صفحه نمایش داده می‌شوند."
          />
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold mb-1">گزارش‌ها و تحلیل</h2>
        <p className="text-sm text-muted-foreground">تصویری جامع از عملکرد تیم پشتیبانی</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="میانگین کل"
          value={toPersianDigits(avg.toFixed(1))}
          icon={Award}
          accent="primary"
        />
        <KpiCard
          title="کل بررسی‌ها"
          value={reviews.length}
          icon={BarChart3}
          accent="mint"
        />
        <KpiCard
          title="موارد بحرانی"
          value={reviews.filter((r) => r.status === "critical").length}
          icon={AlertTriangle}
          accent="danger"
        />
        <KpiCard
          title="نرخ تایید"
          value={
            toPersianDigits(
              Math.round(
                (reviews.filter((r) => r.status === "approved").length /
                  Math.max(reviews.length, 1)) *
                  100,
              ),
            ) + "٪"
          }
          icon={TrendingUp}
          accent="primary"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SectionCard title="روند ماهانه عملکرد" className="lg:col-span-2">
          <div dir="ltr" className="w-full">
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={monthlyData}>
                <defs>
                  <linearGradient id="anag" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  orientation="left"
                  domain={[0, 10]}
                />
                <Tooltip
                  formatter={(v: number) => toPersianDigits(Number(v).toFixed(1))}
                  contentStyle={{ borderRadius: 12, direction: "rtl" }}
                />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  fill="url(#anag)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="توزیع وضعیت">
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={statusDist}
                dataKey="value"
                nameKey="name"
                innerRadius={50}
                outerRadius={90}
                paddingAngle={3}
              >
                {statusDist.map((_, i) => (
                  <Cell key={i} fill={COLORS[i]} />
                ))}
              </Pie>
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Tooltip formatter={(v: number) => toPersianDigits(v)} />
            </PieChart>
          </ResponsiveContainer>
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="میانگین امتیاز در هر دسته">
          <div dir="ltr" className="w-full">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={categoryData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="cat" tick={{ fontSize: 11, fill: "var(--foreground)" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  orientation="left"
                  domain={[0, 10]}
                />
                <Tooltip
                  formatter={(v: number) => toPersianDigits(Number(v).toFixed(1))}
                  contentStyle={{ borderRadius: 12, direction: "rtl" }}
                />
                <Bar dataKey="avg" fill="var(--chart-2)" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="حجم بررسی‌های ماهانه">
          <div dir="ltr" className="w-full">
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  orientation="left"
                />
                <Tooltip
                  formatter={(v: number) => toPersianDigits(v)}
                  contentStyle={{ borderRadius: 12, direction: "rtl" }}
                />
                <Line
                  type="monotone"
                  dataKey="reviews"
                  stroke="var(--chart-1)"
                  strokeWidth={3}
                  dot={{ fill: "var(--chart-2)", r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="رتبه‌بندی کارشناسان">
        {ranking.length === 0 ? (
          <p className="text-center py-8 text-muted-foreground">داده‌ای موجود نیست</p>
        ) : (
          <ResponsiveContainer width="100%" height={Math.max(280, ranking.length * 40)}>
            <BarChart data={ranking} layout="vertical" margin={{ right: 20 }}>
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
                width={120}
                orientation="right"
              />
              <Tooltip
                formatter={(v: number) => toPersianDigits(Number(v).toFixed(1))}
                contentStyle={{ borderRadius: 12, direction: "rtl" }}
              />
              <Bar dataKey="score" fill="var(--chart-1)" radius={[0, 8, 8, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </SectionCard>
    </div>
  );
}
