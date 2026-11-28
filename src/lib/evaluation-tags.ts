export const EVALUATION_TAGS = [
  "عدم وضوح و شفافیت در توضیحات",
  "لحن نامناسب و انتقال حس ناخوشایند",
  "لحن غیر صمیمانه",
  "عدم ایجاد حس اطمینان",
  "عدم توانایی در تشخیص مسئله",
  "نادیده گرفتن اطلاعات قبلی",
  "عدم استفاده از امکانات موجود",
  "عدم همدلی یا دلجویی",
  "عدم پاسخگویی به تمامی سوالات",
  "ارسال پاسخ نادرست",
  "ارائه پاسخ‌های غیرضروری یا پیچیده",
  "پاسخ‌های کوتاه یا سطحی",
] as const;

export type EvaluationTag = (typeof EVALUATION_TAGS)[number];

export function parseTags(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // not JSON
    }
  }
  return [];
}
