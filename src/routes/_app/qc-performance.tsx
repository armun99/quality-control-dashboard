import { createFileRoute } from "@tanstack/react-router";

import { DashboardDateRangeBar } from "@/components/dashboard-date-range-bar";
import { DataError, DataLoading } from "@/components/data-state";
import { SectionCard } from "@/components/dashboard-ui";
import {
  DashboardDateRangeProvider,
  useDashboardDateRange,
} from "@/contexts/dashboard-date-range-context";
import { useApiQuery } from "@/hooks/use-api-query";
import { useRequireRole } from "@/hooks/use-require-role";
import { apiGet } from "@/lib/api";
import { buildDashboardApiQuery } from "@/lib/agent-evaluations-query";
import { dashboardQueryCacheOptions } from "@/lib/dashboard-query-cache";
import { toPersianDigits } from "@/lib/persian";

export const Route = createFileRoute("/_app/qc-performance")({
  component: QcPerformancePageGuard,
});

type QcPerformanceRow = {
  id: string;
  name: string;
  evaluationsCount: number;
  objectionsCount: number;
  discussedCount: number;
  approvedCount: number;
  approvedDiscussedCount: number;
  approvedUndiscussedCount: number;
  rejectedCount: number;
  rejectedDiscussedCount: number;
  rejectedUndiscussedCount: number;
};

type QcPerformancePayload = {
  rows: QcPerformanceRow[];
};

function QcPerformancePageGuard() {
  const { allowed, loading } = useRequireRole(["manager"]);
  if (loading || !allowed) return null;
  return (
    <DashboardDateRangeProvider>
      <QcPerformancePage />
    </DashboardDateRangeProvider>
  );
}

function SplitCount({
  total,
  withTag,
  withoutTag,
}: {
  total: number;
  withTag: number;
  withoutTag: number;
}) {
  return (
    <div className="space-y-0.5">
      <div className="font-medium tabular-nums">{toPersianDigits(total)}</div>
      <div className="text-[11px] text-muted-foreground leading-snug">
        <span className="text-emerald-700 dark:text-emerald-400">
          با تگ: {toPersianDigits(withTag)}
        </span>
        <span className="mx-1 opacity-40">·</span>
        <span className="text-amber-700 dark:text-amber-400">
          بدون تگ: {toPersianDigits(withoutTag)}
        </span>
      </div>
    </div>
  );
}

function QcPerformancePage() {
  const { preset, startKey, endKey } = useDashboardDateRange();
  const { data, isLoading, isError, refetch } = useApiQuery({
    queryKey: ["qc-performance", preset, startKey, endKey],
    queryFn: () =>
      apiGet<QcPerformancePayload>(
        `/api/dashboard/qc-performance${buildDashboardApiQuery(preset, startKey, endKey)}`,
      ),
    ...dashboardQueryCacheOptions,
  });

  const rows = data?.rows ?? [];

  return (
    <div className="space-y-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">ارزیابی عملکرد کارشناسان QC</h1>
        <p className="text-sm text-muted-foreground mt-1">
          تعداد بررسی، اعتراض‌ها و تفکیک تایید/رد بر اساس تگ بررسی سرپرست در بازه انتخاب‌شده
        </p>
      </header>

      <DashboardDateRangeBar />

      {isLoading ? (
        <DataLoading />
      ) : isError ? (
        <DataError onRetry={() => void refetch()} />
      ) : (
        <SectionCard title={`کارشناسان QC (${toPersianDigits(rows.length)})`}>
          <div className="overflow-x-auto rounded-lg border border-border/70">
            <table className="w-full text-sm min-w-[56rem]">
              <thead className="bg-muted/40">
                <tr className="text-right text-muted-foreground border-b border-border">
                  <th className="py-2.5 px-3 font-medium">کارشناس QC</th>
                  <th className="py-2.5 px-3 font-medium">تعداد بررسی</th>
                  <th className="py-2.5 px-3 font-medium">اعتراض ثبت‌شده</th>
                  <th className="py-2.5 px-3 font-medium">با تگ بررسی سرپرست</th>
                  <th className="py-2.5 px-3 font-medium">تایید شده</th>
                  <th className="py-2.5 px-3 font-medium">رد شده</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-border/60 hover:bg-muted/20 align-top">
                    <td className="py-3 px-3 font-medium whitespace-nowrap">{row.name}</td>
                    <td className="py-3 px-3 tabular-nums">
                      {toPersianDigits(row.evaluationsCount)}
                    </td>
                    <td className="py-3 px-3 tabular-nums">
                      {toPersianDigits(row.objectionsCount)}
                    </td>
                    <td className="py-3 px-3 tabular-nums">
                      {toPersianDigits(row.discussedCount)}
                    </td>
                    <td className="py-3 px-3">
                      <SplitCount
                        total={row.approvedCount}
                        withTag={row.approvedDiscussedCount}
                        withoutTag={row.approvedUndiscussedCount}
                      />
                    </td>
                    <td className="py-3 px-3">
                      <SplitCount
                        total={row.rejectedCount}
                        withTag={row.rejectedDiscussedCount}
                        withoutTag={row.rejectedUndiscussedCount}
                      />
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      هنوز کارشناس QC فعالی ثبت نشده است
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
