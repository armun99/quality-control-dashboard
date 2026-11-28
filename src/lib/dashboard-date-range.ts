import { formatJalaliDate, getTodayLocalDateKey, toLocalDateKey } from "@/lib/persian";

export type DashboardDatePreset = "all" | "today" | "7d" | "30d" | "custom";

export const DASHBOARD_ALL_TIME_KEYS = { startKey: "all", endKey: "all" } as const;

export function isDashboardAllTime(startKey: string, endKey: string): boolean {
  return startKey === DASHBOARD_ALL_TIME_KEYS.startKey && endKey === DASHBOARD_ALL_TIME_KEYS.endKey;
}

export function getDateKeyFromValue(value: unknown): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = new Date(String(value ?? ""));
  if (!Number.isNaN(d.getTime())) return toLocalDateKey(d);
  return String(value ?? "").slice(0, 10);
}

export function getDashboardDateRangeBounds(
  preset: DashboardDatePreset,
  customFrom: string,
  customTo: string,
): { startKey: string; endKey: string } {
  const today = getTodayLocalDateKey();

  if (preset === "all") {
    return { ...DASHBOARD_ALL_TIME_KEYS };
  }

  if (preset === "today") {
    return { startKey: today, endKey: today };
  }

  if (preset === "7d") {
    const start = new Date();
    start.setDate(start.getDate() - 6);
    return { startKey: toLocalDateKey(start), endKey: today };
  }

  if (preset === "30d") {
    const start = new Date();
    start.setDate(start.getDate() - 29);
    return { startKey: toLocalDateKey(start), endKey: today };
  }

  const from = customFrom || today;
  const to = customTo || today;
  const startKey = from <= to ? from : to;
  const endKey = from <= to ? to : from;
  return { startKey, endKey };
}

export function isDateKeyInRange(dateKey: string, startKey: string, endKey: string): boolean {
  if (isDashboardAllTime(startKey, endKey)) return true;
  return dateKey >= startKey && dateKey <= endKey;
}

/** آخرین N روز (تقویمی) که حداقل یک ارزیابی دارند — بدون روزهای خالی */
export function buildLastNDaysWithDataKeys(keysFromData: Iterable<string>, maxDays: number): string[] {
  return [...new Set(keysFromData)]
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, maxDays)
    .sort((a, b) => a.localeCompare(b));
}

/** برای نمودار روند: در حالت «همه» فقط روزهایی که داده دارند */
export function buildChartDateKeys(
  preset: DashboardDatePreset,
  startKey: string,
  endKey: string,
  keysFromData: Iterable<string>,
): string[] {
  if (preset === "all") {
    return [...new Set(keysFromData)].filter(Boolean).sort();
  }
  return enumerateDateKeysInRange(startKey, endKey);
}

export function enumerateDateKeysInRange(startKey: string, endKey: string): string[] {
  const start = new Date(startKey);
  const end = new Date(endKey);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];

  const keys: string[] = [];
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  const endDate = new Date(end);
  endDate.setHours(0, 0, 0, 0);

  while (cursor <= endDate) {
    keys.push(toLocalDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return keys;
}

export function getDashboardRangeLabel(
  preset: DashboardDatePreset,
  startKey: string,
  endKey: string,
): string {
  if (preset === "all") return "همه";
  if (preset === "today") return "امروز";
  if (preset === "7d") return "۷ روز اخیر";
  if (preset === "30d") return "ماه اخیر";
  if (startKey === endKey) return formatJalaliDate(startKey);
  return `${formatJalaliDate(startKey)} – ${formatJalaliDate(endKey)}`;
}
