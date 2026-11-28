import { apiGet } from "@/lib/api";
import type { AppRole } from "@/hooks/use-auth";
import { formatJalaliDateTime } from "@/lib/persian";

export type OnlineUser = {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  last_seen_at: string;
};

export type OnlineUsersResponse = {
  windowMinutes: number;
  count: number;
  users: OnlineUser[];
};

export function fetchOnlineUsers(): Promise<OnlineUsersResponse> {
  return apiGet<OnlineUsersResponse>("/api/presence/online");
}

export function formatLastVisit(lastSeenAt: unknown, isOnline: boolean): string {
  if (isOnline) return "الان در پنل";
  if (lastSeenAt == null || lastSeenAt === "") return "ثبت نشده";
  return formatJalaliDateTime(String(lastSeenAt));
}
