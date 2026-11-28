/**
 * اتصال MySQL فقط برای اسکریپت‌های import (اکسل / تولید SQL).
 *
 * اگر `DB_IMPORT_USER` ست شود، همان کاربر (مثلاً root) برای این اسکریپت‌ها استفاده می‌شود؛
 * رمز: ابتدا `DB_IMPORT_PASSWORD`، در غیر این صورت `DB_PASSWORD`.
 * اگر `DB_IMPORT_USER` خالی باشد، مثل API از `DB_USER` / `DB_PASSWORD` استفاده می‌شود.
 */
import "dotenv/config";
import mysql from "mysql2/promise";

const importUser = process.env.DB_IMPORT_USER?.trim();
const user = importUser || process.env.DB_USER || "qcapp";
const password = importUser
  ? (process.env.DB_IMPORT_PASSWORD ?? process.env.DB_PASSWORD ?? "")
  : (process.env.DB_PASSWORD ?? "");

const apiPort = Number(process.env.PORT ?? NaN);
let mysqlPort = Number(process.env.DB_PORT ?? "3306");
if (!Number.isFinite(mysqlPort) || mysqlPort < 1 || mysqlPort > 65535) {
  mysqlPort = 3306;
}
// رایج: DB_PORT اشتباهی مثل PORT اپ (مثلاً 4000) کپی شده باشد
if (Number.isFinite(apiPort) && mysqlPort === apiPort) {
  console.error(
    `[import] DB_PORT=${mysqlPort} با PORT اپ یکی است — برای MySQL معمولاً باید 3306 باشد. موقت از 3306 استفاده می‌شود؛ در backend/.env درست کنید: DB_PORT=3306`,
  );
  mysqlPort = 3306;
}

export const importPool = mysql.createPool({
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: mysqlPort,
  user,
  password,
  database: process.env.DB_NAME ?? "qc_dashboard",
  waitForConnections: true,
  connectionLimit: 5,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
});

if (importUser) {
  console.log(`[import] اتصال اسکریپت با کاربر MySQL: ${user} (DB_IMPORT_USER)`);
}

/** برای `main().catch`: توضیح رایج خطای ER_ACCESS_DENIED (مثلاً root فقط از localhost). */
export function logMysqlAccessDeniedHint(err: unknown): void {
  const e = err as { code?: string; errno?: number; sqlMessage?: string; message?: string };
  const msg = String(e?.sqlMessage ?? e?.message ?? "");
  const denied =
    e?.code === "ER_ACCESS_DENIED_ERROR" ||
    e?.errno === 1045 ||
    /Access denied for user/i.test(msg);
  if (!denied) return;
  console.error(
    [
      "",
      "راهنمای MySQL «Access denied»:",
      "  • رمز اشتباه است، یا",
      "  • این کاربر MySQL برای هاست کلاینتی که سرور می‌بیند اجازهٔ اتصال ندارد.",
      "    root روی بسیاری از VPSها فقط از داخل همان سرور (127.0.0.1) مجاز است؛ از لپ‌تاپ با IP اینترنت معمولاً root جواب نمی‌دهد.",
      "  ساده‌ترین کار: `DB_IMPORT_USER` و `DB_IMPORT_PASSWORD` را از `.env` بردارید تا دوباره همان `DB_USER` / `DB_PASSWORD` استفاده شود.",
      "  اگر حتماً از راه دور لازم است: روی سرور برای کاربر اپ (یا کاربر جدید غیر root) با host مناسب GRANT کنید؛ اتصال root از اینترنت توصیه نمی‌شود.",
      "",
    ].join("\n"),
  );
}
