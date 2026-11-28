import { ArrowDownWideNarrow, ArrowUpWideNarrow } from "lucide-react";
import { useMemo, useState } from "react";

import { SearchableSelect } from "@/components/searchable-select";
import { SectionCard } from "@/components/dashboard-ui";
import { Button } from "@/components/ui/button";
import { EVAL_CATEGORIES, type EvalCategoryKey } from "@/lib/eval-categories";
import { toPersianDigits } from "@/lib/persian";

export type LeaderboardParamAvgs = Record<EvalCategoryKey, number | null>;

export type LeaderboardRow = {
  id: string;
  name: string;
  avgScore: number | null;
  evaluationCount: number;
  paramAvgs: LeaderboardParamAvgs;
};

export type LeaderboardMetricKey = "final" | EvalCategoryKey;

const LEADERBOARD_METRIC_OPTIONS: { value: LeaderboardMetricKey; label: string }[] = [
  { value: "final", label: "امتیاز نهایی" },
  ...EVAL_CATEGORIES.map((c) => ({ value: c.key, label: c.label })),
];

type SortDir = "desc" | "asc";

function scoreForSort(score: number | null, dir: SortDir): number {
  if (score != null) return score;
  return dir === "desc" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
}

function rankBadgeClass(rank: number): string {
  if (rank === 1) return "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30";
  if (rank === 2) return "bg-slate-400/15 text-slate-700 dark:text-slate-300 border-slate-400/30";
  if (rank === 3) return "bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30";
  return "bg-muted text-muted-foreground border-border";
}

function metricValue(row: LeaderboardRow, metric: LeaderboardMetricKey): number | null {
  if (metric === "final") return row.avgScore;
  return row.paramAvgs?.[metric] ?? null;
}

function metricLabel(metric: LeaderboardMetricKey): string {
  return LEADERBOARD_METRIC_OPTIONS.find((o) => o.value === metric)?.label ?? "میانگین";
}

function emptyParamAvgs(): LeaderboardParamAvgs {
  return {
    tone: null,
    empathy_assurance: null,
    problem_solving: null,
    clarity: null,
  };
}

export function normalizeLeaderboardRows(rows: LeaderboardRow[]): LeaderboardRow[] {
  return rows.map((row) => ({
    ...row,
    paramAvgs: row.paramAvgs ?? emptyParamAvgs(),
  }));
}

export function ManagerLeaderboard({ rows }: { rows: LeaderboardRow[] }) {
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [metric, setMetric] = useState<LeaderboardMetricKey>("final");

  const normalizedRows = useMemo(() => normalizeLeaderboardRows(rows), [rows]);
  const selectedMetricLabel = metricLabel(metric);

  const sorted = useMemo(() => {
    return [...normalizedRows].sort((a, b) => {
      const aScore = scoreForSort(metricValue(a, metric), sortDir);
      const bScore = scoreForSort(metricValue(b, metric), sortDir);
      const scoreCmp = sortDir === "desc" ? bScore - aScore : aScore - bScore;
      if (scoreCmp !== 0) return scoreCmp;
      const countCmp = b.evaluationCount - a.evaluationCount;
      if (countCmp !== 0) return countCmp;
      return a.name.localeCompare(b.name, "fa");
    });
  }, [normalizedRows, sortDir, metric]);

  return (
    <SectionCard title="لیدربورد کارشناسان پشتیبانی">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full sm:max-w-xs">
            <SearchableSelect
              value={metric}
              onValueChange={(v) => setMetric(v as LeaderboardMetricKey)}
              options={LEADERBOARD_METRIC_OPTIONS}
              placeholder="معیار رتبه‌بندی"
              searchable={false}
              className="w-full"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant={sortDir === "desc" ? "default" : "outline"}
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => setSortDir("desc")}
            >
              <ArrowDownWideNarrow className="size-3.5" />
              بیشترین
            </Button>
            <Button
              type="button"
              variant={sortDir === "asc" ? "default" : "outline"}
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => setSortDir("asc")}
            >
              <ArrowUpWideNarrow className="size-3.5" />
              کمترین
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border/70">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr className="text-right text-muted-foreground border-b border-border">
                <th className="py-2.5 px-3 font-medium w-16 text-center">رتبه</th>
                <th className="py-2.5 px-3 font-medium">کارشناس پشتیبانی</th>
                <th className="py-2.5 px-3 font-medium">میانگین {selectedMetricLabel}</th>
                <th className="py-2.5 px-3 font-medium">تعداد ارزیابی</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row, index) => {
                const rank = index + 1;
                const value = metricValue(row, metric);
                return (
                  <tr key={row.id} className="border-b border-border/60 hover:bg-muted/20">
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-flex min-w-7 justify-center rounded-full border px-2 py-0.5 text-xs font-semibold ${rankBadgeClass(rank)}`}
                      >
                        {toPersianDigits(rank)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-medium">{row.name}</td>
                    <td className="py-2.5 px-3">
                      {value != null ? (
                        <span className="font-semibold text-primary">
                          {toPersianDigits(value.toFixed(1))}
                          <span className="text-xs font-normal text-muted-foreground"> / ۱۰</span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground">
                      {toPersianDigits(row.evaluationCount)}
                    </td>
                  </tr>
                );
              })}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-muted-foreground">
                    کارشناس پشتیبانی ثبت‌شده‌ای وجود ندارد
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </SectionCard>
  );
}
