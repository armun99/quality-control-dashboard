import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth, getPrimaryRole } from "@/hooks/use-auth";
import { AppMobileNav, AppSidebar } from "@/components/app-sidebar";
import { DashboardBotanicalBg } from "@/components/dashboard-botanical-bg";
import { MotionPage } from "@/components/motion/primitives";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserAvatar } from "@/components/user-avatar";
import { usePresenceHeartbeat } from "@/hooks/use-presence-heartbeat";
import { ROLE_LABELS } from "@/lib/persian";
import { isImmersiveTheme, useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

function AppLayout() {
  const { user, profile, roles, loading } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const immersive = isImmersiveTheme(theme);

  usePresenceHeartbeat(!loading && !!user && !!profile);

  useEffect(() => {
    if (!loading && (!user || !profile)) navigate({ to: "/login" });
  }, [loading, user, profile, navigate]);

  // Full-page spinner only while session is being checked.
  // Missing user/profile (after loading finishes) must not trap here forever.
  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="size-10 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
          <p className="text-xs text-muted-foreground">در حال بررسی ورود...</p>
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    return null;
  }

  const primaryRole = getPrimaryRole(roles);

  return (
    <div
      className={cn(
        "relative min-h-screen flex w-full",
        immersive ? "bg-transparent" : "bg-background",
      )}
    >
      <AppSidebar profile={profile} primaryRole={primaryRole} />
      <div
        className={cn(
          "relative flex-1 flex flex-col min-w-0 min-h-screen dashboard-botanical-shell",
          immersive && "!bg-transparent",
        )}
      >
        <DashboardBotanicalBg pathname={pathname} />
        <header
          className={cn(
            "relative z-20 h-14 md:h-16 px-4 md:px-6 flex items-center justify-between gap-3 shrink-0",
            immersive
              ? cn(
                  "border-b border-border bg-transparent backdrop-blur-[2px]",
                  "before:pointer-events-none before:absolute before:inset-0 before:-z-10",
                  "before:bg-gradient-to-b before:from-black/30 before:via-black/8 before:to-transparent",
                )
              : "border-b border-border bg-card/80 backdrop-blur-md",
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <AppMobileNav profile={profile} primaryRole={primaryRole} />
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar profile={profile} size="md" />
              <div className="min-w-0">
                <p
                  className={cn(
                    "text-sm font-semibold truncate leading-tight",
                    immersive && "drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)]",
                  )}
                >
                  {profile.full_name}
                </p>
                <p
                  className={cn(
                    "text-xs truncate leading-tight mt-0.5",
                    immersive
                      ? "text-muted-foreground drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]"
                      : "text-muted-foreground",
                  )}
                >
                  {ROLE_LABELS[primaryRole]}
                </p>
              </div>
            </div>
          </div>
          <ThemeToggle />
        </header>
        <main className="relative z-10 flex-1 p-4 md:p-6 overflow-y-auto overflow-x-hidden">
          <MotionPage key={pathname}>
            <Outlet />
          </MotionPage>
        </main>
      </div>
    </div>
  );
}
