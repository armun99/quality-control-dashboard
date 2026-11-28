import { CHANNEL_LABELS } from "@/lib/persian";

export type HistoryChange = {
  field: string;
  from: unknown;
  to: unknown;
};

export type HistoryEntry = {
  id: string;
  event_type: "baseline" | "edit";
  changed_by: string | null;
  changed_by_name: string | null;
  created_at: string;
  changes: HistoryChange[];
};

export type ObjectionHistoryResponse = {
  objection_id: string;
  evaluation_id: string;
  entries: HistoryEntry[];
};

/** Persian labels for tracked evaluation fields (spec). */
export const EVAL_HISTORY_FIELD_LABELS: Record<string, string> = {
  tone: "لحن",
  empathy_assurance: "همدلی و ایجاد اطمینان",
  problem_solving: "تشخیص و حل مسئله",
  clarity: "وضوح و شفافیت",
  final_score: "امتیاز نهایی",
  notes: "بازخورد",
  internal_notes: "یادداشت داخلی",
  tags: "تگ‌ها",
  chat_id: "شناسه چت",
  chat_topic: "موضوع چت",
  contact_channel: "کانال",
  period_type: "نوع دوره",
  period_date: "تاریخ گفتگو",
};

const PERIOD_TYPE_LABELS: Record<string, string> = {
  daily: "روزانه",
  weekly: "هفتگی",
};

export function formatHistoryValue(field: string, value: unknown): string {
  if (value == null || value === "") return "—";
  if (field === "tags" && Array.isArray(value)) {
    return value.length ? value.map(String).join("، ") : "—";
  }
  if (field === "period_type") {
    const key = String(value);
    return PERIOD_TYPE_LABELS[key] ?? key;
  }
  if (field === "contact_channel") {
    const key = String(value);
    return CHANNEL_LABELS[key as keyof typeof CHANNEL_LABELS] ?? key;
  }
  if (typeof value === "number") return String(value); // UI layer can wrap with toPersianDigits
  return String(value);
}

export function historyFieldLabel(field: string): string {
  return EVAL_HISTORY_FIELD_LABELS[field] ?? field;
}
