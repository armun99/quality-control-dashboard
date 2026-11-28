/**
 * منطق مشترک import اکسل/CSV → agent_evaluations (تاریخ، نمره، تگ، ستون‌ها).
 */
import * as jalaali from "jalaali-js";
import type { Pool } from "mysql2/promise";

const VALID_CONTACT_CHANNELS = new Set(["چت", "تیکت", "تماس"]);

/** کانال ارتباطی: چت / تیکت / تماس — در غیر این صورت null */
export function normalizeContactChannel(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  const s = String(raw).trim();
  return VALID_CONTACT_CHANNELS.has(s) ? s : null;
}

/** همان وزن‌های محصول: لحن ۲۰٪، همدلی ۳۰٪، تشخیص ۳۰٪، وضوح ۲۰٪ */
export function weightedFinal(
  tone: number,
  empathy: number,
  problem: number,
  clarity: number,
): number {
  return Number((tone * 0.2 + empathy * 0.3 + problem * 0.3 + clarity * 0.2).toFixed(2));
}

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export function persianDigitsToAscii(s: string): string {
  let t = s.replace(/[۰-۹]/g, (ch) => String(FA_DIGITS.indexOf(ch)));
  t = t.replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
  return t;
}

export function toNum(v: unknown): number {
  if (v === "" || v === null || v === undefined) return NaN;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const s = persianDigitsToAscii(String(v).trim()).replace(/,/g, ".");
  return Number(s);
}

export function jalaliCellToMysqlDate(cell: unknown): string | null {
  const raw = String(cell ?? "").trim();
  if (!raw) return null;
  const norm = persianDigitsToAscii(raw);
  const parts = norm.split(/[-/]/).map((p) => p.trim());
  if (parts.length !== 3) return null;
  const jy = parseInt(parts[0], 10);
  const jm = parseInt(parts[1], 10);
  const jd = parseInt(parts[2], 10);
  if (![jy, jm, jd].every((n) => Number.isFinite(n))) return null;
  if (!jalaali.isValidJalaaliDate(jy, jm, jd)) return null;
  const { gy, gm, gd } = jalaali.toGregorian(jy, jm, jd);
  return `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
}

/** سطر اول اکسل: نرمال‌سازی برای تطابق با نام ستون دیتابیس */
export function normalizeExcelHeaderKey(cell: unknown): string {
  const s = persianDigitsToAscii(
    String(cell ?? "")
      .trim()
      .replace(/^\uFEFF/, ""),
  );
  return s
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

/** تاریخ `period_date`: عدد سریال اکسل، یا `YYYY-MM-DD` میلادی، یا شمسی مثل قبل */
export function cellToMysqlPeriodDate(cell: unknown): string | null {
  if (cell === "" || cell === null || cell === undefined) return null;
  if (typeof cell === "number" && Number.isFinite(cell)) {
    const d = new Date(Math.round((cell - 25569) * 86400 * 1000));
    if (!Number.isNaN(d.getTime())) {
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    }
  }
  const s = persianDigitsToAscii(String(cell).trim());
  const gm = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (gm) {
    const y = parseInt(gm[1], 10);
    const mo = parseInt(gm[2], 10);
    const d = parseInt(gm[3], 10);
    if ([y, mo, d].every((n) => Number.isFinite(n)) && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      // Years in the Persian-calendar range are Jalali (e.g. 1403-07-01), not Gregorian.
      if (y >= 1200 && y <= 1500) {
        return jalaliCellToMysqlDate(`${y}-${mo}-${d}`);
      }
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  // XLSX sometimes emits US short dates like 10/15/25 when raw:false
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (us) {
    const mo = parseInt(us[1]!, 10);
    const d = parseInt(us[2]!, 10);
    let y = parseInt(us[3]!, 10);
    if (us[3]!.length === 2) y += y >= 70 ? 1900 : 2000;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 1970 && y <= 2100) {
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  return jalaliCellToMysqlDate(cell);
}

export type SheetLayout = { mode: "legacy" } | { mode: "keys"; col: Map<string, number> };

/** اگر سطر اول (`period_date` یا `date`) و (`agent_id` یا `full_name`) داشته باشد → حالت هدر DB */
export function detectSheetLayout(matrix: unknown[][]): SheetLayout {
  const first = matrix[0];
  if (!Array.isArray(first) || first.length === 0) return { mode: "legacy" };
  const col = new Map<string, number>();
  for (let j = 0; j < first.length; j++) {
    const k = normalizeExcelHeaderKey(first[j]);
    if (k && !col.has(k)) col.set(k, j);
  }
  const hasPeriod = col.has("period_date") || col.has("date");
  const hasAgent = col.has("agent_id") || col.has("full_name");
  if (hasPeriod && hasAgent) return { mode: "keys", col };
  return { mode: "legacy" };
}

/** اولین ستون موجود از `keys` که مقدار غیرخالی دارد */
export function rowGetCoalesce(row: unknown[], col: Map<string, number>, keys: string[]): unknown {
  for (const k of keys) {
    if (!col.has(k)) continue;
    const j = col.get(k)!;
    const v = row[j];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

export function rowGet(row: unknown[], col: Map<string, number>, key: string): unknown {
  const j = col.get(key);
  if (j === undefined) return undefined;
  return row[j];
}

/** سلول `tags`: آرایهٔ JSON رشته‌ها؛ اگر خالی → []؛ اگر JSON نامعتبر → null */
export function tagsFromJsonCell(cell: unknown): string[] | null {
  const raw = String(cell ?? "").trim();
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return null;
    const out: string[] = [];
    for (const x of v) {
      if (typeof x !== "string") continue;
      const t = x.trim();
      if (t) out.push(t);
    }
    return out;
  } catch {
    return null;
  }
}

/** تگ‌های جدا شده با کاما/؛ از یک سلول متنی */
export function tagsFromDelimitedCell(cell: unknown): string[] {
  const raw = String(cell ?? "").trim();
  if (!raw) return [];
  return raw
    .split(/[,،;]/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export const COL = {
  date: 0,
  agentName: 1,
  chatId: 2,
  topic: 3,
  notes: 4,
  err1: 5,
  err2: 6,
  err3: 7,
  userRating: 8,
  tone: 9,
  empathy: 10,
  problem: 11,
  clarity: 12,
} as const;

const KNOWN_TAGS = new Set<string>([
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
]);

export function tagsFromRow(row: unknown[]): string[] {
  const out: string[] = [];
  for (const idx of [COL.err1, COL.err2, COL.err3] as const) {
    const t = String(row[idx] ?? "").trim();
    if (t && KNOWN_TAGS.has(t)) out.push(t);
  }
  return out;
}

function dedupeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const s = t.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

/**
 * در حالت keys: تگ از ستون `tags` —
 * JSON آرایه (`["تگ۱","تگ۲"]`)، چندتایی با کاما/؛، یا یک برچسب تکی (مثل ستون قدیمی final tag).
 * اگر ستون `tags` خالی باشد، از tag_1..3 / err1..3 (فقط برچسب‌های شناخته‌شده) استفاده می‌شود.
 */
export function tagsFromKeysRow(row: unknown[], col: Map<string, number>): string[] {
  const tagsCell = rowGet(row, col, "tags");
  if (tagsCell !== undefined && tagsCell !== "" && tagsCell !== null) {
    const parsed = tagsFromJsonCell(tagsCell);
    if (parsed !== null) return dedupeTags(parsed);

    const delimited = tagsFromDelimitedCell(tagsCell);
    if (delimited.length > 0) return dedupeTags(delimited);

    const single = String(tagsCell).trim();
    return single ? [single] : [];
  }

  const out: string[] = [];
  for (const k of [
    "tag_1",
    "tag_2",
    "tag_3",
    "tag1",
    "tag2",
    "tag3",
    "err1",
    "err2",
    "err3",
  ] as const) {
    const j = col.get(k);
    if (j === undefined) continue;
    const t = String(row[j] ?? "").trim();
    if (t && KNOWN_TAGS.has(t)) out.push(t);
  }
  return dedupeTags(out);
}

export function normName(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

/** UUID v4 (و نسخه‌های نزدیک) — برای ستون کارشناس وقتی به‌جای نام، `profiles.id` گذاشته شده */
const UUID_CELL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** فقط UUID معتبر؛ برای ستون `evaluator_id` در اکسل */
export function parseStrictUuidCell(cell: unknown): string | null {
  const raw = String(cell ?? "").trim();
  if (!raw) return null;
  const ascii = persianDigitsToAscii(raw)
    .replace(/^\{|\}$/g, "")
    .trim()
    .toLowerCase();
  return UUID_CELL.test(ascii) ? ascii : null;
}

/**
 * ستون کارشناس (معمولاً ستون دوم): اگر متن شبیه UUID باشد → همان `agent_id`؛
 * وگرنه نگاشت با `byName` از `full_name`.
 */
export function cellToAgentId(cell: unknown, byName: Map<string, string>): string | null {
  const uuid = parseStrictUuidCell(cell);
  if (uuid) return uuid;
  const raw = String(cell ?? "").trim();
  if (!raw) return null;
  const key = normName(raw);
  if (!key) return null;
  return byName.get(key) ?? null;
}

/**
 * نگاشت نام نرمال‌شده → `profiles.id` برای ستون `agent_id`.
 * فقط از `profiles`؛ نیازی به نقش `support_agent` در `user_roles` نیست.
 * اگر چند پروفایل `full_name` یکسان داشته باشند، قدیمی‌ترین (`created_at` اول) برمی‌گردد.
 */
export async function mapNormNameToProfileId(pool: Pool): Promise<Map<string, string>> {
  const [rows] = await pool.execute(`SELECT id, full_name FROM profiles ORDER BY created_at ASC`);
  const byName = new Map<string, string>();
  for (const r of rows as { id: string; full_name: string }[]) {
    const key = normName(r.full_name);
    if (!key) continue;
    if (!byName.has(key)) byName.set(key, r.id);
  }
  return byName;
}

/** برای لیترال SQL (رشته‌های تک‌نقلوی MySQL) */
export function sqlStringLiteral(s: string): string {
  return "'" + s.replace(/\\/g, "\\\\").replace(/'/g, "''") + "'";
}

export function sqlNullableString(s: string | null): string {
  if (s === null) return "NULL";
  return sqlStringLiteral(s);
}

/**
 * اسکریپت import فقط evaluatorهایی را قبول می‌کند که در user_roles نقش qc_expert یا manager داشته باشند
 * (مثل API اپ). اگر خطا گرفتید، این تابع دلیل دقیق را می‌سازد.
 */
export async function assertEvaluatorEligibility(pool: Pool, evaluatorId: string): Promise<void> {
  const dbName = process.env.DB_NAME ?? "(تنظیم نشده)";
  const dbHost = process.env.DB_HOST ?? "(تنظیم نشده)";

  const [profRows] = await pool.execute("SELECT id, full_name FROM profiles WHERE id = ?", [
    evaluatorId,
  ]);
  const prow = (profRows as { id: string; full_name: string }[])[0];
  if (!prow) {
    throw new Error(
      `این UUID در جدول profiles این دیتابیس پیدا نشد.\n` +
        `اتصال فعلی: DB_HOST=${dbHost}  DB_NAME=${dbName}\n` +
        `UUID: ${evaluatorId}\n\n` +
        `اگر در phpMyAdmin همان کاربر را می‌بینید ولی اینجا نه، تقریباً همیشه یعنی به دو MySQL مختلف وصل شده‌اید:\n` +
        `  • phpMyAdmin در docker-compose به سرویس «mysql» داخل شبکهٔ Docker وصل است.\n` +
        `  • import روی سرور با DB_HOST=127.0.0.1 معمولاً MySQL روی خودِ ماشین است — نه همان ولوم دادهٔ کانتینر.\n\n` +
        `کار درست یکی از این‌هاست:\n` +
        `  ۱) در docker-compose برای سرویس mysql پورت publish کنید (مثلاً ports: - "127.0.0.1:3306:3306") و در .env همان پورت را بزنید؛\n` +
        `  ۲) یا import را جایی اجرا کنید که DB_HOST همان «mysql» است (داخل شبکهٔ Docker).\n` +
        `  ۳) تست: mysql -h127.0.0.1 -uUSER -p -e "SELECT id FROM profiles WHERE id='${evaluatorId}'" qc_dashboard — اگر خالی بود، همان MySQL اشتباه است.\n`,
    );
  }

  const [roleRows] = await pool.execute("SELECT role FROM user_roles WHERE user_id = ?", [
    evaluatorId,
  ]);
  const roles = (roleRows as { role: string }[]).map((r) => r.role);
  const ok = roles.some((r) => r === "qc_expert" || r === "manager");
  if (!ok) {
    throw new Error(
      `کاربر «${prow.full_name}» (${evaluatorId}) در profiles هست، اما در user_roles نقش qc_expert یا manager ندارد.\n` +
        `نقش‌های فعلی این user_id: ${roles.length ? roles.join(", ") : "(هیچ ردیفی در user_roles)"}\n\n` +
        `در phpMyAdmin یک ردیف اضافه کنید (مقدار id را یک UUID جدید بگذارید):\n` +
        `INSERT INTO user_roles (id, user_id, role, created_at) VALUES (UUID(), '${evaluatorId}', 'qc_expert', NOW(3));`,
    );
  }
}
