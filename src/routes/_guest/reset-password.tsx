import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, Loader2 } from "lucide-react";

import { apiPost } from "@/lib/api";

export const Route = createFileRoute("/_guest/reset-password")({
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token") ?? "");
  }, []);

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      toast.error("لینک بازنشانی نامعتبر است. دوباره از صفحه فراموشی رمز درخواست دهید.");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("رمز جدید و تکرار آن یکسان نیستند");
      return;
    }
    if (password.length < 6) {
      toast.error("رمز جدید باید حداقل ۶ کاراکتر باشد");
      return;
    }

    setLoading(true);
    try {
      await apiPost("/api/auth/reset-password", { token, password });
      toast.success("رمز عبور بروزرسانی شد");
      navigate({ to: "/login" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid place-items-center bg-background p-6">
      <div className="w-full max-w-md bg-card border border-border rounded-2xl p-8 shadow-card">
        <div className="size-12 rounded-xl gradient-primary grid place-items-center mb-4">
          <ShieldCheck className="size-6 text-white" />
        </div>
        <h2 className="text-xl font-bold mb-1">بازنشانی رمز عبور</h2>
        <p className="text-sm text-muted-foreground mb-6">رمز عبور جدید خود را وارد کنید</p>
        <form onSubmit={handle} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">رمز عبور جدید</label>
            <input
              type="password"
              required
              minLength={6}
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              className="w-full rounded-lg border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="••••••••"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">تکرار رمز جدید</label>
            <input
              type="password"
              required
              minLength={6}
              dir="ltr"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className="w-full rounded-lg border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !token}
            className="w-full gradient-primary text-white rounded-lg py-2.5 text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading && <Loader2 className="size-4 animate-spin" />}
            بروزرسانی رمز
          </button>
          <Link
            to="/login"
            className="block text-center text-sm text-muted-foreground hover:text-primary"
          >
            بازگشت به ورود
          </Link>
        </form>
      </div>
    </div>
  );
}
