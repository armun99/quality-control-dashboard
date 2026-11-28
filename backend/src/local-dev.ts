import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool } from "mysql2/promise";

import { ALL_ROLES, type AppRole } from "./roles.js";

export type { AppRole };

export type LocalDevAccount = {
  id: string;
  email: string;
  password: string;
  full_name: string;
  role: AppRole;
};

type LocalDevConfig = {
  accounts: LocalDevAccount[];
};

const VALID_ROLES = new Set<AppRole>(ALL_ROLES);
const backendRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const configPath = path.join(backendRoot, "local-dev.json");

let cachedConfig: LocalDevConfig | null | undefined;

function parseConfig(): LocalDevConfig | null {
  if (!fs.existsSync(configPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, "utf8")) as { accounts?: unknown };
    if (!Array.isArray(raw.accounts) || raw.accounts.length === 0) return null;

    const accounts: LocalDevAccount[] = [];
    for (const item of raw.accounts) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const id = typeof row.id === "string" ? row.id.trim() : "";
      const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
      const password = typeof row.password === "string" ? row.password : "";
      const full_name = typeof row.full_name === "string" ? row.full_name.trim() : "";
      const role = row.role as AppRole;
      if (!id || !email || !password || !full_name || !VALID_ROLES.has(role)) continue;
      accounts.push({ id, email, password, full_name, role });
    }
    return accounts.length > 0 ? { accounts } : null;
  } catch {
    console.warn("[local-dev] Could not read local-dev.json");
    return null;
  }
}

export function getLocalDevConfig(): LocalDevConfig | null {
  if (process.env.NODE_ENV !== "production") {
    return parseConfig();
  }
  if (cachedConfig === undefined) cachedConfig = parseConfig();
  return cachedConfig;
}

/** Only on non-production when LOCAL_DEV_ACCOUNTS=true and local-dev.json exists. */
export function isLocalDevAuthEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  if (process.env.LOCAL_DEV_ACCOUNTS !== "true") return false;
  return getLocalDevConfig() !== null;
}

export function findLocalDevAccountByEmail(email: string): LocalDevAccount | null {
  const cfg = getLocalDevConfig();
  if (!cfg) return null;
  const normalized = email.trim().toLowerCase();
  return cfg.accounts.find((a) => a.email === normalized) ?? null;
}

export function findLocalDevAccountById(userId: string): LocalDevAccount | null {
  const cfg = getLocalDevConfig();
  if (!cfg) return null;
  return cfg.accounts.find((a) => a.id === userId) ?? null;
}

export function verifyLocalDevPassword(account: LocalDevAccount, password: string): boolean {
  return account.password === password;
}

export function buildLocalDevAuthMe(account: LocalDevAccount) {
  const now = new Date().toISOString();
  return {
    user: {
      id: account.id,
      email: account.email,
    },
    profile: {
      id: account.id,
      full_name: account.full_name,
      email: account.email,
      avatar_url: null,
      is_active: true,
      created_at: now,
      updated_at: now,
      last_seen_at: null,
    },
    roles: [account.role],
  };
}

/** Upsert local accounts into MySQL so API data endpoints work with the same user ids. */
export async function syncLocalDevAccountsToDb(pool: Pool): Promise<number> {
  const cfg = getLocalDevConfig();
  if (!cfg) return 0;

  const conn = await pool.getConnection();
  let synced = 0;
  try {
    await conn.beginTransaction();
    for (const account of cfg.accounts) {
      const hash = bcrypt.hashSync(account.password, 12);
      await conn.execute(
        `INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE email = VALUES(email), password_hash = VALUES(password_hash)`,
        [account.id, account.email, hash],
      );
      await conn.execute(
        `INSERT INTO profiles (id, full_name, email, avatar_url, is_active) VALUES (?, ?, ?, NULL, 1)
         ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), email = VALUES(email), is_active = 1`,
        [account.id, account.full_name, account.email],
      );
      await conn.execute("DELETE FROM user_roles WHERE user_id = ?", [account.id]);
      await conn.execute("INSERT INTO user_roles (id, user_id, role) VALUES (UUID(), ?, ?)", [
        account.id,
        account.role,
      ]);
      synced += 1;
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return synced;
}

export function logLocalDevStatus(): void {
  if (!isLocalDevAuthEnabled()) return;
  const count = getLocalDevConfig()?.accounts.length ?? 0;
  console.log(`[local-dev] ${count} local account(s) from local-dev.json (server ignores this file)`);
}
