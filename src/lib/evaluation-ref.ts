/** کوتاه‌سازی UUID برای نمایش (بدون خط تیره) */
export function shortRefId(id: string, length = 8): string {
  return id.replace(/-/g, "").slice(0, length).toUpperCase();
}

/** کد ارزیابی — بر اساس id اصلی در دیتابیس */
export function formatEvaluationDbId(id: string): string {
  return `EV-${shortRefId(id)}`;
}

function normalizeRefSearchQuery(raw: string): string {
  return raw.trim().toLowerCase().replace(/^#/, "").replace(/^ev-/, "").replace(/-/g, "");
}

/** جستجو روی شناسه چت یا id / کد ارزیابی (EV-…) */
export function evaluationMatchesRefSearch(
  row: { id: string; chat_id?: string | null },
  rawQuery: string,
): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const qLower = trimmed.toLowerCase();
  const chat = (row.chat_id ?? "").toLowerCase();
  if (chat.includes(qLower)) return true;

  const idNorm = row.id.toLowerCase().replace(/-/g, "");
  const qNorm = normalizeRefSearchQuery(trimmed);
  if (qNorm && idNorm.includes(qNorm)) return true;

  const dbCode = formatEvaluationDbId(row.id).toLowerCase();
  if (dbCode.includes(qLower)) return true;

  return false;
}

/** برچسب شناسهٔ ارزیابی — اولویت با chat_id، همیشه با کد دیتابیس */
export function evaluationRefLabel(row: {
  id: string;
  chat_id?: string | null;
}): string {
  if (row.chat_id?.trim()) return `#${row.chat_id.trim()}`;
  return formatEvaluationDbId(row.id);
}
