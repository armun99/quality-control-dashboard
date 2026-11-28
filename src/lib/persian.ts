// Persian utilities
const persianDigits = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => persianDigits[Number(d)]);
}

export function formatNumber(n: number, opts?: Intl.NumberFormatOptions): string {
  return toPersianDigits(new Intl.NumberFormat("en-US", opts).format(n));
}

import { format as formatJalali } from "date-fns-jalali";

export function toLocalDateKey(value: Date | string): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = typeof value === "string" ? new Date(value) : value;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function getTodayLocalDateKey(): string {
  return toLocalDateKey(new Date());
}

/** YYYY-MM-DD → Date in local timezone (avoids UTC shift from `new Date('YYYY-MM-DD')`) */
export function parseDateKeyLocal(key: string): Date | null {
  const k = String(key ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return null;
  const [y, m, d] = k.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

export function getDateKeyFromValue(value: unknown): string {
  if (value == null || value === "") return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : toLocalDateKey(value);
  }
  const fromKey = parseDateKeyLocal(String(value));
  if (fromKey) return toLocalDateKey(fromKey);
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? "" : toLocalDateKey(d);
}

export function normalizeDateRangeKeys(
  from: string,
  to: string,
): { lo: string; hi: string } | null {
  const a = getDateKeyFromValue(from);
  const b = getDateKeyFromValue(to || from);
  if (!a) return null;
  return a <= b ? { lo: a, hi: b } : { lo: b, hi: a };
}

export function isDateKeyInRange(dateKey: string, lo: string, hi: string): boolean {
  const k = getDateKeyFromValue(dateKey);
  if (!k) return false;
  return k >= lo && k <= hi;
}

function parseToDate(date: Date | string): Date | null {
  if (date instanceof Date) {
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const s = String(date ?? "").trim();
  if (!s) return null;

  // `last_seen_at` در MySQL معمولاً به شکل `YYYY-MM-DD HH:mm:ss` برمی‌گردد.
  // parseDateKeyLocal هر رشته‌ای که با YYYY-MM-DD شروع شود را به "روزِ بدون ساعت" تبدیل می‌کرد
  // و باعث نمایش 00:00 می‌شد. پس فقط وقتی رشته دقیقاً تاریخِ بدون ساعت است، از آن استفاده می‌کنیم.
  const dateKeyCandidate = s.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateKeyCandidate) && s.length === 10) {
    const fromKey = parseDateKeyLocal(s);
    if (fromKey) return fromKey;
  }

  // تبدیل فرمت MySQL datetime به ISO برای سازگاری parsing در مرورگرها
  // (مثلاً `2026-05-26 08:12:33` -> `2026-05-26T08:12:33`)
  const normalized = s.includes(" ") ? s.replace(" ", "T") : s;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatJalaliDate(date: Date | string, fmt = "yyyy/MM/dd"): string {
  const d = parseToDate(date);
  if (!d) return "—";
  return toPersianDigits(formatJalali(d, fmt));
}

export function formatJalaliDateTime(date: Date | string): string {
  return formatJalaliDate(date, "yyyy/MM/dd - HH:mm");
}

export const ROLE_LABELS = {
  manager: "مدیر",
  supervisor: "سرپرست",
  qc_expert: "کارشناس کنترل کیفیت",
  support_agent: "کارشناس پشتیبانی",
} as const;

export const STATUS_LABELS = {
  pending: "در انتظار بررسی",
  in_progress: "در حال بررسی",
  reviewed: "بررسی شده",
  approved: "تایید شده",
  warning: "هشدار",
  critical: "بحرانی",
  needs_training: "نیاز به آموزش",
} as const;

export const CHANNEL_LABELS = {
  chat: "چت",
  email: "ایمیل",
  phone: "تلفن",
  whatsapp: "واتساپ",
  instagram: "اینستاگرام",
  telegram: "تلگرام",
} as const;
