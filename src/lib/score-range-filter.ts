import { toPersianDigits } from "@/lib/persian";

export type ScoreRangeFilter = "all" | "r0_4" | "r4_6" | "r6_8" | "r8_10";

export const SCORE_RANGE_OPTIONS: {
  value: ScoreRangeFilter;
  label: string;
  optionClass: string;
  selectedClass: string;
}[] = [
  { value: "all", label: "همه امتیازها", optionClass: "", selectedClass: "text-foreground" },
  {
    value: "r0_4",
    label: `${toPersianDigits("0")} – ${toPersianDigits("4")}`,
    optionClass: "text-destructive",
    selectedClass: "text-destructive",
  },
  {
    value: "r4_6",
    label: `${toPersianDigits("4")} – ${toPersianDigits("6")}`,
    optionClass: "text-amber-600 dark:text-amber-400",
    selectedClass: "text-amber-600 dark:text-amber-400",
  },
  {
    value: "r6_8",
    label: `${toPersianDigits("6")} – ${toPersianDigits("8")}`,
    optionClass: "text-primary",
    selectedClass: "text-primary",
  },
  {
    value: "r8_10",
    label: `${toPersianDigits("8")} – ${toPersianDigits("10")}`,
    optionClass: "text-emerald-600 dark:text-emerald-400",
    selectedClass: "text-emerald-600 dark:text-emerald-400",
  },
];

export function matchesScoreRange(score: number, range: ScoreRangeFilter): boolean {
  const s = Number(score);
  if (!Number.isFinite(s)) return false;
  if (range === "all") return true;
  if (range === "r0_4") return s >= 0 && s < 4;
  if (range === "r4_6") return s >= 4 && s < 6;
  if (range === "r6_8") return s >= 6 && s < 8;
  return s >= 8 && s <= 10;
}
