/** In-process TTL cache (single backend instance). */

const DEFAULT_TTL_MS = Number(process.env.DASHBOARD_CACHE_TTL_MS ?? "120000");

/** دستورالعمل‌ها کم‌تغییرند — پیش‌فرض ۱۰ دقیقه (invalidate روی ویرایش). */
export const INSTRUCTIONS_CACHE_TTL_MS = Number(
  process.env.INSTRUCTIONS_CACHE_TTL_MS ?? "600000",
);

export const INSTRUCTIONS_LIST_CACHE_KEY = "instructions:list";

export const BEST_CONVERSATIONS_CACHE_TTL_MS = Number(
  process.env.BEST_CONVERSATIONS_CACHE_TTL_MS ?? "600000",
);

export const BEST_CONVERSATIONS_LIST_CACHE_KEY = "best-conversations:list";

type Entry = { value: unknown; expiresAt: number };

const store = new Map<string, Entry>();

export function cacheGet<T>(key: string): T | undefined {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function cacheSet(key: string, value: unknown, ttlMs = DEFAULT_TTL_MS): void {
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export async function cacheGetOrSet<T>(
  key: string,
  factory: () => Promise<T>,
  ttlMs = DEFAULT_TTL_MS,
): Promise<T> {
  const hit = cacheGet<T>(key);
  if (hit !== undefined) return hit;
  const value = await factory();
  cacheSet(key, value, ttlMs);
  return value;
}

export function invalidateByPrefix(prefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}

export function bustDashboardCaches(): void {
  invalidateByPrefix("dash:");
}

export function bustInstructionsCache(): void {
  store.delete(INSTRUCTIONS_LIST_CACHE_KEY);
}

export function bustBestConversationsCache(): void {
  store.delete(BEST_CONVERSATIONS_LIST_CACHE_KEY);
}

/** لیست کاربران برای صفحه مدیریت — کم‌تغییر، invalidate روی ویرایش نقش/وضعیت. */
export const USERS_DIRECTORY_CACHE_TTL_MS = Number(
  process.env.USERS_DIRECTORY_CACHE_TTL_MS ?? "300000",
);

export const USERS_DIRECTORY_CACHE_KEY = "users:directory";

export function bustUsersDirectoryCache(): void {
  store.delete(USERS_DIRECTORY_CACHE_KEY);
}
