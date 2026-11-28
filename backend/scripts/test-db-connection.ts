/**
 * تست ساده اتصال به MySQL
 * اجرا از پوشه backend:
 *   npx tsx scripts/test-db-connection.ts
 */
import "dotenv/config";
import mysql from "mysql2/promise";

const cfg = {
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: Number(process.env.DB_PORT ?? "3306"),
  user: process.env.DB_USER ?? "",
  password: process.env.DB_PASSWORD ?? "",
  database: process.env.DB_NAME ?? "",
};

console.log("\n--- تنظیمات اتصال ---");
console.log(`  host     : ${cfg.host}`);
console.log(`  port     : ${cfg.port}`);
console.log(`  user     : ${cfg.user}`);
console.log(`  database : ${cfg.database}`);
console.log("---------------------\n");

try {
  const conn = await mysql.createConnection(cfg);

  // تست ۱: سلامت اتصال
  const [ping] = await conn.execute("SELECT 1 AS ok");
  console.log("✓ اتصال موفق:", ping);

  // تست ۲: لیست جداول
  const [tables] = await conn.execute("SHOW TABLES");
  console.log("\n✓ جداول دیتابیس:");
  for (const row of tables as Record<string, string>[]) {
    console.log("  -", Object.values(row)[0]);
  }

  // تست ۳: تعداد رکورد در profiles
  const [count] = (await conn.execute("SELECT COUNT(*) AS total FROM profiles")) as [
    { total: number }[],
    unknown,
  ];
  console.log(`\n✓ تعداد کاربران در profiles: ${count[0].total}`);

  await conn.end();
  console.log("\n✓ اتصال بسته شد. همه چیز درست است.\n");
} catch (err: unknown) {
  const e = err as { code?: string; message?: string };
  console.error("\n✗ خطا:", e.message);

  if (e.code === "ECONNREFUSED") {
    console.error(
      "  → اتصال رد شد. احتمالاً تونل SSH فعال نیست.\n" +
        "    در ترمینال دیگری اجرا کنید:\n" +
        "    ssh -N -L 3307:127.0.0.1:3307 taraz\n" +
        "    و DB_PORT=3307 در .env بگذارید.\n",
    );
  } else if (e.code === "ER_ACCESS_DENIED_ERROR") {
    console.error("  → یوزر یا رمز MySQL اشتباه است (یا این کاربر از این host مجاز نیست).\n");
  } else if (e.code === "ETIMEDOUT" || e.code === "ENOTFOUND") {
    console.error(
      "  → سرور قابل دسترس نیست (IP اشتباه یا فایروال).\n" +
        "    اگر مستقیم وصل می‌شوید، از تونل SSH استفاده کنید.\n",
    );
  }
  process.exit(1);
}
