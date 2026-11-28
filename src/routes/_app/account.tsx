import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronLeft, KeyRound, Loader2, Mail, Shield } from "lucide-react";
import { toast } from "sonner";

import { apiPost } from "@/lib/api";
import { getPrimaryRole, useAuth } from "@/hooks/use-auth";
import { ROLE_LABELS } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_app/account")({
  component: AccountPage,
});

function AccountPage() {
  const { profile, roles } = useAuth();
  const primaryRole = getPrimaryRole(roles);
  const roleLabel = ROLE_LABELS[primaryRole];

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const resetPasswordForm = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const handlePasswordOpenChange = (open: boolean) => {
    setPasswordOpen(open);
    if (!open) resetPasswordForm();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("رمز جدید و تکرار آن یکسان نیستند");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("رمز جدید باید حداقل ۶ کاراکتر باشد");
      return;
    }

    setLoading(true);
    try {
      await apiPost("/api/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      toast.success("رمز عبور با موفقیت تغییر کرد");
      handlePasswordOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در تغییر رمز");
    } finally {
      setLoading(false);
    }
  };

  const displayName = profile?.full_name?.trim() || "کاربر";
  const email = profile?.email ?? "";

  return (
    <div className="max-w-md">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight">حساب کاربری</h1>
        <p className="text-sm text-muted-foreground mt-1">اطلاعات ورود و امنیت حساب</p>
      </header>

      <section className="rounded-2xl border border-border bg-card shadow-soft overflow-hidden">
        <div className="p-6 flex flex-col items-center text-center border-b border-border/60 bg-muted/20">
          {profile ? (
            <UserAvatar
              profile={profile}
              size="xl"
              className="mb-4 ring-4 ring-background shadow-md"
            />
          ) : null}
          <h2 className="text-xl font-semibold text-foreground leading-tight">{displayName}</h2>
          <span
            className={cn(
              "mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
              "bg-primary/10 text-primary",
            )}
          >
            <Shield className="size-3.5" aria-hidden />
            {roleLabel}
          </span>
        </div>

        <div className="divide-y divide-border/60">
          <div className="flex items-center gap-4 px-5 py-4">
            <div className="size-10 shrink-0 rounded-xl bg-muted grid place-items-center">
              <Mail className="size-4 text-muted-foreground" aria-hidden />
            </div>
            <div className="min-w-0 flex-1 text-start">
              <p className="text-xs text-muted-foreground mb-0.5">ایمیل</p>
              <p className="text-sm font-medium truncate dir-ltr text-end" title={email}>
                {email || "—"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPasswordOpen(true)}
            className="flex w-full items-center gap-4 px-5 py-4 text-start transition-colors hover:bg-muted/40"
          >
            <div className="size-10 shrink-0 rounded-xl bg-muted grid place-items-center">
              <KeyRound className="size-4 text-muted-foreground" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">رمز عبور</p>
              <p className="text-xs text-muted-foreground mt-0.5">برای تعویض رمز عبور کلیک کنید</p>
            </div>
            <ChevronLeft className="size-4 shrink-0 text-muted-foreground rotate-180" aria-hidden />
          </button>
        </div>
      </section>

      <Dialog open={passwordOpen} onOpenChange={handlePasswordOpenChange}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle>تغییر رمز عبور</DialogTitle>
            <DialogDescription>رمز فعلی و رمز جدید را وارد کنید.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="current-password">رمز فعلی</Label>
              <Input
                id="current-password"
                type="password"
                required
                minLength={6}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                dir="ltr"
                autoComplete="current-password"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-password">رمز جدید</Label>
              <Input
                id="new-password"
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                dir="ltr"
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">تکرار رمز جدید</Label>
              <Input
                id="confirm-password"
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                dir="ltr"
                autoComplete="new-password"
              />
            </div>
            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handlePasswordOpenChange(false)}
                disabled={loading}
              >
                انصراف
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? <Loader2 className="animate-spin" /> : null}
                ذخیره
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
