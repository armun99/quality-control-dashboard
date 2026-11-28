import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, Circle, Trash2 } from "lucide-react";

import { apiDelete, apiGet, apiPatch } from "@/lib/api";
import { useApiQuery } from "@/hooks/use-api-query";
import { useAuth, type AppRole } from "@/hooks/use-auth";
import { SearchableSelect } from "@/components/searchable-select";
import { SectionCard, StatusBadge } from "@/components/dashboard-ui";
import { fetchOnlineUsers, formatLastVisit } from "@/lib/presence";
import { ROLE_LABELS, formatJalaliDate, toPersianDigits } from "@/lib/persian";
import { toast } from "sonner";
import { useRequireRole } from "@/hooks/use-require-role";
export const Route = createFileRoute("/_app/users")({
  component: UsersPageGuard,
});

function UsersPageGuard() {
  const { allowed, loading } = useRequireRole(["manager", "supervisor"]);
  if (loading || !allowed) return null;
  return <UsersPage />;
}

type LastSeenSort = "none" | "desc" | "asc";

function lastSeenSortValue(
  profile: Record<string, unknown>,
  onlineUserIds: Set<string>,
): number {
  if (onlineUserIds.has(String(profile.id))) return Number.POSITIVE_INFINITY;
  const raw = profile.last_seen_at;
  if (raw == null) return Number.NEGATIVE_INFINITY;
  const t = new Date(String(raw)).getTime();
  return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
}

function UsersPage() {
  const { user, roles } = useAuth();
  const canMutate = roles.includes("manager");
  const qc = useQueryClient();
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [lastSeenSort, setLastSeenSort] = useState<LastSeenSort>("none");

  const { data } = useApiQuery({
    queryKey: ["users-list"],
    queryFn: async () =>
      apiGet<{ profiles: Array<Record<string, unknown>>; roles: Array<Record<string, unknown>> }>(
        "/api/users-directory",
      ),
    staleTime: 2 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });

  const { data: onlineData } = useApiQuery({
    queryKey: ["presence-online"],
    queryFn: fetchOnlineUsers,
    refetchInterval: 30_000,
  });

  const profiles = data?.profiles ?? [];
  const onlineUsers = onlineData?.users ?? [];
  const onlineWindow = onlineData?.windowMinutes ?? 5;
  const onlineUserIds = useMemo(() => new Set(onlineUsers.map((u) => u.id)), [onlineUsers]);
  const allRoles = data?.roles ?? [];

  const sortedProfiles = useMemo(() => {
    if (lastSeenSort === "none") return profiles;
    const dir = lastSeenSort === "desc" ? -1 : 1;
    return [...profiles].sort((a, b) => {
      const av = lastSeenSortValue(a, onlineUserIds);
      const bv = lastSeenSortValue(b, onlineUserIds);
      if (av === bv) return 0;
      return av > bv ? dir : -dir;
    });
  }, [profiles, lastSeenSort, onlineUserIds]);

  const cycleLastSeenSort = () =>
    setLastSeenSort((prev) => (prev === "none" ? "desc" : prev === "desc" ? "asc" : "none"));

  const setActive = async (id: string, is_active: boolean) => {
    try {
      await apiPatch(`/api/profiles/${id}/active`, { is_active });
      toast.success(is_active ? "کاربر فعال شد" : "کاربر غیرفعال شد");
      void qc.invalidateQueries({ queryKey: ["users-list"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "خطا");
    }
  };

  const changeRole = async (userId: string, newRole: AppRole) => {
    try {
      await apiPatch(`/api/users/${userId}/role`, { role: newRole });
      toast.success("نقش بروزرسانی شد");
      void qc.invalidateQueries({ queryKey: ["users-list"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "خطا");
    }
  };

  const deleteMutation = useMutation({
    mutationFn: async (userId: string) => {
      await apiDelete(`/api/users/${userId}`);
    },
    onSuccess: () => {
      toast.success("کاربر حذف شد");
      setDeleteConfirmId(null);
      void qc.invalidateQueries({ queryKey: ["users-list"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "خطا در حذف کاربر"),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold mb-1">مدیریت کاربران</h2>
          <p className="text-sm text-muted-foreground">مدیریت اعضای تیم و نقش‌ها</p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-muted/30 px-3 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground shrink-0">
            <Circle className="size-2 fill-emerald-500 text-emerald-500" />
            الان در پنل ({toPersianDigits(onlineUsers.length)})
          </span>
          <span className="text-muted-foreground hidden sm:inline">·</span>
          {onlineUsers.length === 0 ? (
            <span className="text-muted-foreground">
              در {toPersianDigits(onlineWindow)} دقیقهٔ اخیر کسی فعال نبوده
            </span>
          ) : (
            <span className="text-muted-foreground leading-relaxed">
              {onlineUsers.map((u, i) => (
                <span key={u.id}>
                  {i > 0 ? " · " : ""}
                  <span className="text-foreground">{u.full_name}</span>
                  <span className="opacity-70"> ({ROLE_LABELS[u.role]})</span>
                </span>
              ))}
            </span>
          )}
        </div>
      </div>

      <SectionCard title={`کاربران (${profiles.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-muted-foreground border-b border-border">
                <th className="py-3 px-2 font-medium">نام</th>
                <th className="py-3 px-2 font-medium">ایمیل</th>
                <th className="py-3 px-2 font-medium">نقش</th>
                <th className="py-3 px-2 font-medium">تاریخ عضویت</th>
                <th className="py-3 px-2 font-medium">
                  <button
                    type="button"
                    onClick={cycleLastSeenSort}
                    className="inline-flex items-center gap-1 font-medium hover:text-foreground transition-colors"
                    title="مرتب‌سازی بر اساس آخرین بازدید"
                  >
                    آخرین بازدید
                    {lastSeenSort === "desc" ? (
                      <ArrowDown className="size-3.5" />
                    ) : lastSeenSort === "asc" ? (
                      <ArrowUp className="size-3.5" />
                    ) : (
                      <ArrowUpDown className="size-3.5 opacity-50" />
                    )}
                  </button>
                </th>
                <th className="py-3 px-2 font-medium">وضعیت</th>
                {canMutate && <th className="py-3 px-2 font-medium">عملیات</th>}
              </tr>
            </thead>
            <tbody>
              {sortedProfiles.map((p) => {
                const userId = String(p.id);
                const isSelf = user?.id === userId;
                const userRole = (allRoles.find((r) => String(r.user_id) === userId)?.role ??
                  "support_agent") as AppRole;
                const isOnline = onlineUserIds.has(userId);
                const lastVisitLabel = formatLastVisit(p.last_seen_at, isOnline);

                return (
                  <tr key={userId} className="border-b border-border/60 hover:bg-muted/30">
                    <td className="py-3 px-2 font-medium">{String(p.full_name)}</td>
                    <td className="py-3 px-2 text-muted-foreground" dir="ltr">
                      {String(p.email)}
                    </td>
                    <td className="py-3 px-2">
                      {canMutate ? (
                        <SearchableSelect
                          value={userRole}
                          onValueChange={(role) =>
                            changeRole(userId, role as typeof userRole)
                          }
                          disabled={isSelf}
                          options={(
                            ["manager", "supervisor", "qc_expert", "support_agent"] as const
                          ).map((role) => ({
                            value: role,
                            label: ROLE_LABELS[role],
                          }))}
                          searchable={false}
                          className="min-w-[8.5rem]"
                        />
                      ) : (
                        <span>{ROLE_LABELS[userRole]}</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-muted-foreground">
                      {formatJalaliDate(String(p.created_at))}
                    </td>
                    <td className="py-3 px-2 text-muted-foreground whitespace-nowrap">
                      <span
                        className={
                          isOnline
                            ? "inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium"
                            : ""
                        }
                      >
                        {isOnline && (
                          <Circle className="size-2 shrink-0 fill-current text-current" />
                        )}
                        {lastVisitLabel}
                      </span>
                    </td>
                    <td className="py-3 px-2">
                      <StatusBadge variant={p.is_active ? "success" : "muted"}>
                        {p.is_active ? "فعال" : "غیرفعال"}
                      </StatusBadge>
                    </td>
                    {canMutate && (
                    <td className="py-3 px-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActive(userId, !p.is_active)}
                          disabled={isSelf}
                          className="text-xs text-primary font-medium hover:underline disabled:opacity-50 disabled:no-underline"
                        >
                          {p.is_active ? "غیرفعال‌سازی" : "فعال‌سازی"}
                        </button>
                        {isSelf ? (
                          <span className="text-[11px] text-muted-foreground">(شما)</span>
                        ) : deleteConfirmId === userId ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => deleteMutation.mutate(userId)}
                              disabled={deleteMutation.isPending}
                              className="px-2 py-1 rounded text-xs bg-destructive text-destructive-foreground hover:opacity-90 disabled:opacity-60"
                            >
                              تأیید حذف
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(null)}
                              className="px-2 py-1 rounded text-xs bg-muted hover:bg-muted/80"
                            >
                              انصراف
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(userId)}
                            className="inline-flex items-center gap-1 text-xs text-destructive font-medium hover:underline"
                            title="حذف کاربر"
                          >
                            <Trash2 className="size-3.5" />
                            حذف
                          </button>
                        )}
                      </div>
                    </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>


      </SectionCard>
    </div>
  );
}
