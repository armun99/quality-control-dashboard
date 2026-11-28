import mysql from "mysql2/promise";

const apiPort = Number(process.env.PORT ?? NaN);
let mysqlPort = Number(process.env.DB_PORT ?? "3306");
if (!Number.isFinite(mysqlPort) || mysqlPort < 1 || mysqlPort > 65535) {
  mysqlPort = 3306;
}
if (Number.isFinite(apiPort) && mysqlPort === apiPort) {
  console.error(
    `[db] DB_PORT=${mysqlPort} با PORT اپ یکی است — برای MySQL معمولاً DB_PORT=3306 در .env بگذارید. موقت از 3306 استفاده می‌شود.`,
  );
  mysqlPort = 3306;
}

export const pool = mysql.createPool({
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: mysqlPort,
  user: process.env.DB_USER ?? "qcapp",
  password: process.env.DB_PASSWORD ?? "",
  database: process.env.DB_NAME ?? "qc_dashboard",
  waitForConnections: true,
  connectionLimit: 10,
  connectTimeout: 5000,
});

type Row = Record<string, unknown>;

export async function q<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await pool.execute(sql, params);
  return rows as T[];
}

export async function qOne<T extends Row = Row>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await q<T>(sql, params);
  return rows[0] ?? null;
}
