import { createFileRoute } from "@tanstack/react-router";

import { ManagerLeaderboard, normalizeLeaderboardRows, type LeaderboardRow } from "@/components/dashboards/manager-leaderboard";
import { DashboardDateRangeBar } from "@/components/dashboard-date-range-bar";
import { DataError, DataLoading } from "@/components/data-state";
import { SectionCard } from "@/components/dashboard-ui";
import { DashboardDateRangeProvider, useDashboardDateRange } from "@/contexts/dashboard-date-range-context";
import { useRequireRole } from "@/hooks/use-require-role";
import { useApiQuery } from "@/hooks/use-api-query";
import { buildDashboardApiQuery } from "@/lib/agent-evaluations-query";
import { dashboardQueryCacheOptions } from "@/lib/dashboard-query-cache";
import { apiGet } from "@/lib/api";

export const Route = createFileRoute("/_app/leaderboard")({
  component: LeaderboardPageGuard,
});

function LeaderboardPageGuard() {
  const { allowed, loading } = useRequireRole(["manager", "supervisor", "qc_expert"]);
  if (loading || !allowed) return null;
  return (
    <DashboardDateRangeProvider>
      <LeaderboardPage />
    </DashboardDateRangeProvider>
  );
}

type LeaderboardPayload = {
  metrics: {
    leaderboard: LeaderboardRow[];
  };
};

function LeaderboardPage() {
  const { preset, startKey, endKey } = useDashboardDateRange();
  const { data, isLoading, isError, refetch } = useApiQuery({
    queryKey: ["manager-leaderboard", preset, startKey, endKey],
    queryFn: () =>
      apiGet<LeaderboardPayload>(
        `/api/dashboard/manager${buildDashboardApiQuery(preset, startKey, endKey)}`,
      ),
    ...dashboardQueryCacheOptions,
  });

  return (
    <div className="space-y-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">لیدربورد</h1>
        <p className="text-sm text-muted-foreground mt-1">
          رتبه‌بندی کارشناسان پشتیبانی بر اساس میانگین امتیاز
        </p>
      </header>

      <DashboardDateRangeBar heading="بازه زمانی لیدربورد" />

      {isLoading ? (
        <SectionCard title="در حال بارگذاری">
          <DataLoading message="در حال دریافت لیدربورد..." />
        </SectionCard>
      ) : isError || !data ? (
        <SectionCard title="خطا">
          <DataError
            message="خطا در دریافت لیدربورد"
            hint="ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید."
            onRetry={() => refetch()}
          />
        </SectionCard>
      ) : (
        <ManagerLeaderboard rows={normalizeLeaderboardRows(data.metrics.leaderboard ?? [])} />
      )}
    </div>
  );
}
