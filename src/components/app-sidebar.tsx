import { useState } from "react";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import { LayoutGroup, motion } from "framer-motion";
import {
  LayoutDashboard,
  MessageSquare,
  ListChecks,
  BarChart3,
  Users,
  Settings,
  LogOut,
  TrendingUp,
  UserPlus,
  KeyRound,
  BookOpen,
  MessageSquareWarning,
  ClipboardList,
  Menu,
  Sparkles,
  Trophy,
  BadgeCheck,
} from "lucide-react";
import { type AppRole, type Profile, signOut } from "@/hooks/use-auth";
import { ROLE_LABELS } from "@/lib/persian";
import { UserAvatar } from "@/components/user-avatar";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
}

const MANAGER_NAV: NavItem[] = [
  { to: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { to: "/leaderboard", label: "لیدربورد", icon: Trophy },
  { to: "/qc-performance", label: "ارزیابی عملکرد QC", icon: BadgeCheck },
  { to: "/conversations", label: "مدیریت ارزیابی‌ها", icon: MessageSquare },
  { to: "/agent-reports", label: "ارزیابی عملکرد پشتیبانی", icon: BarChart3 },
  { to: "/Evaluations", label: "ثبت ارزیابی", icon: UserPlus },
  { to: "/objections-review", label: "اعتراض‌ها", icon: ClipboardList },
  { to: "/instructions", label: "دستورالعمل‌ها", icon: BookOpen },
  { to: "/best-conversations", label: "کتابخانه گفتگوهای برتر", icon: Sparkles },
  { to: "/settings", label: "تنظیمات", icon: Settings },
  { to: "/users", label: "مدیریت کاربران", icon: Users },
  { to: "/account", label: "حساب کاربری", icon: KeyRound },
];

/** Same as manager nav, without QC-identity pages. */
const SUPERVISOR_NAV: NavItem[] = MANAGER_NAV.filter((item) => item.to !== "/qc-performance");

const QC_EXPERT_NAV: NavItem[] = [
  { to: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { to: "/leaderboard", label: "لیدربورد", icon: Trophy },
  { to: "/Evaluations", label: "ثبت ارزیابی", icon: UserPlus },
  { to: "/conversations", label: "مدیریت ارزیابی‌ها", icon: MessageSquare },
  { to: "/agent-reports", label: "ارزیابی عملکرد پشتیبانی", icon: BarChart3 },
  { to: "/objections-review", label: "پاسخ به اعتراض‌ها", icon: ClipboardList },
  { to: "/instructions", label: "دستورالعمل‌ها", icon: BookOpen },
  { to: "/best-conversations", label: "کتابخانه گفتگوهای برتر", icon: Sparkles },
  { to: "/settings", label: "تنظیمات", icon: Settings },
  { to: "/account", label: "حساب کاربری", icon: KeyRound },
];

const SUPPORT_AGENT_NAV: NavItem[] = [
  { to: "/performance", label: "عملکرد من", icon: TrendingUp },
  { to: "/my-evaluations", label: "ارزیابی‌های من", icon: ListChecks },
  { to: "/objections", label: "ثبت اعتراض", icon: MessageSquareWarning },
  { to: "/instructions", label: "دستورالعمل", icon: BookOpen },
  { to: "/best-conversations", label: "کتابخانه گفتگوهای برتر", icon: Sparkles },
  { to: "/account", label: "حساب کاربری", icon: KeyRound },
];

const NAV_BY_ROLE: Record<AppRole, NavItem[]> = {
  manager: MANAGER_NAV,
  supervisor: SUPERVISOR_NAV,
  qc_expert: QC_EXPERT_NAV,
  support_agent: SUPPORT_AGENT_NAV,
};

function SidebarLogo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cn("flex items-center justify-center", className)}>
      <img
        src="/taraz-logo-dark.svg"
        alt="تراز پنل"
        className="h-10 w-auto select-none md:h-14"
        draggable={false}
      />
    </Link>
  );
}

function SidebarNavLinks({
  items,
  pathname,
  variant,
  onNavigate,
}: {
  items: NavItem[];
  pathname: string;
  variant: "desktop" | "mobile";
  onNavigate?: () => void;
}) {
  const linkList = (
    <div className="space-y-1">
      {items.map((item) => {
        const active = pathname === item.to || pathname.startsWith(item.to + "/");
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={cn(
              "relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
              active
                ? "text-primary-foreground"
                : "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-white",
            )}
          >
            {active && variant === "desktop" && (
              <motion.span
                layoutId="sidebar-active-pill"
                className="absolute inset-0 rounded-lg bg-primary shadow-soft"
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
              />
            )}
            {active && variant === "mobile" && (
              <span className="absolute inset-0 rounded-lg bg-primary shadow-soft" />
            )}
            <item.icon className="relative z-10 size-4 shrink-0" />
            <span className="relative z-10">{item.label}</span>
          </Link>
        );
      })}
    </div>
  );

  if (variant === "desktop") {
    return <LayoutGroup>{linkList}</LayoutGroup>;
  }

  return linkList;
}

function SidebarUserFooter({
  profile,
  primaryRole,
  onLogout,
}: {
  profile: Profile;
  primaryRole: AppRole;
  onLogout: () => void;
}) {
  return (
    <div className="border-t border-sidebar-border p-4">
      <div className="flex items-center gap-3 mb-3">
        <UserAvatar profile={profile} size="md" className="ring-sidebar-border" />
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate">{profile.full_name}</div>
          <div className="text-xs opacity-70 truncate">{ROLE_LABELS[primaryRole]}</div>
        </div>
      </div>
      <button
        type="button"
        onClick={onLogout}
        className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-sidebar-accent/60 hover:bg-sidebar-accent text-sm transition-colors"
      >
        <LogOut className="size-4" />
        خروج
      </button>
    </div>
  );
}

function SidebarNavPanel({
  profile,
  primaryRole,
  variant,
  onNavigate,
}: {
  profile: Profile;
  primaryRole: AppRole;
  variant: "desktop" | "mobile";
  onNavigate?: () => void;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const items = NAV_BY_ROLE[primaryRole];

  const handleLogout = async () => {
    onNavigate?.();
    await signOut();
    navigate({ to: "/login" });
  };

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="px-4 py-5 border-b border-sidebar-border md:px-6 md:py-6">
        <SidebarLogo />
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 scrollbar-thin">
        <SidebarNavLinks
          items={items}
          pathname={pathname}
          variant={variant}
          onNavigate={onNavigate}
        />
      </nav>

      <SidebarUserFooter profile={profile} primaryRole={primaryRole} onLogout={handleLogout} />
    </div>
  );
}

export function AppMobileNav({
  profile,
  primaryRole,
}: {
  profile: Profile;
  primaryRole: AppRole;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="md:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="h-auto gap-2 rounded-xl px-2 py-1.5 hover:bg-muted/80"
          aria-label="باز کردن منو"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card shadow-sm">
            <Menu className="size-5" />
          </span>
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-[min(100vw,18rem)] border-sidebar-border bg-sidebar p-0 text-sidebar-foreground [&>button]:border-sidebar-border [&>button]:bg-sidebar-accent/50 [&>button]:text-sidebar-foreground [&>button]:hover:bg-sidebar-accent"
      >
        <SheetTitle className="sr-only">منوی ناوبری</SheetTitle>
        <SidebarNavPanel
          profile={profile}
          primaryRole={primaryRole}
          variant="mobile"
          onNavigate={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
    </div>
  );
}

export function AppSidebar({ profile, primaryRole }: { profile: Profile; primaryRole: AppRole }) {
  return (
    <aside className="relative z-20 hidden md:flex w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground">
      <SidebarNavPanel profile={profile} primaryRole={primaryRole} variant="desktop" />
    </aside>
  );
}
