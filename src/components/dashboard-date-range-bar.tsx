import { CalendarRange } from "lucide-react";

import { SearchableSelect } from "@/components/searchable-select";
import { useDashboardDateRange } from "@/contexts/dashboard-date-range-context";
import { JalaliDateRangePicker } from "@/components/jalali-date-range-picker";
import type { DashboardDatePreset } from "@/lib/dashboard-date-range";
import { formatJalaliDate, getTodayLocalDateKey, toLocalDateKey } from "@/lib/persian";

const PRESETS: { value: DashboardDatePreset; label: string }[] = [
  { value: "all", label: "همه" },
  { value: "today", label: "امروز" },
  { value: "7d", label: "هفته اخیر" },
  { value: "30d", label: "ماه اخیر" },
  { value: "custom", label: "سفارشی" },
];

function dateKeyMinusDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - days);
  return toLocalDateKey(dt);
}

type DashboardDateRangeBarProps = {
  heading?: string;
};

export function DashboardDateRangeBar({ heading = "بازه زمانی داشبورد" }: DashboardDateRangeBarProps) {
  const { preset, setPreset, customFrom, customTo, setCustomRange, startKey, endKey, label } =
    useDashboardDateRange();

  const rangeSummary =
    preset === "all"
      ? label
      : startKey === endKey
        ? formatJalaliDate(startKey)
        : `${formatJalaliDate(startKey)} تا ${formatJalaliDate(endKey)}`;

  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-soft">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-10 shrink-0 rounded-xl bg-primary/10 text-primary grid place-items-center">
            <CalendarRange className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">{heading}</p>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{rangeSummary}</p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 shrink-0">
          <div>
            <SearchableSelect
              id="dashboard-date-preset"
              value={preset}
              onValueChange={(value) => {
                const next = value as DashboardDatePreset;
                setPreset(next);
                if (next === "custom") {
                  const today = getTodayLocalDateKey();
                  setCustomRange(dateKeyMinusDays(today, 29), today);
                }
              }}
              options={PRESETS.map((p) => ({ value: p.value, label: p.label }))}
              placeholder="بازه زمانی"
              searchable={false}
              className="min-w-38"
            />
          </div>

          {preset === "custom" && (
            <div className="w-full sm:w-auto sm:min-w-[14rem] sm:max-w-xs">
              <JalaliDateRangePicker
                from={customFrom}
                to={customTo}
                onChange={(from, to) => setCustomRange(from, to)}
                placeholder="از تاریخ — تا تاریخ"
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
