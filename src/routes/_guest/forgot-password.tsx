import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2, ArrowRight } from "lucide-react";
import { toast } from "sonner";

import { apiPost } from "@/lib/api";

export const Route = createFileRoute("/_guest/forgot-password")({
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiPost<{ ok: boolean; message?: string }>("/api/auth/request-reset", {
        email: email.trim(),
      });
      setSent(true);
      toast.success(res.message ?? "درخواست ثبت شد");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در ارسال درخواست");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      <div className="hidden lg:flex lg:w-1/2 bg-sidebar text-sidebar-foreground p-12 flex-col gradient-primary relative">
        <img src="/taraz-logo-dark.svg" alt="تراز" className="h-16 w-auto" />
        <div className="flex-1 flex items-center justify-center text-center text-white">
          <h1 className="text-3xl font-bold leading-snug">بازیابی رمز عبور</h1>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 bg-background">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex justify-center mb-8">
            <img src="/taraz-logo.svg" alt="تراز" className="h-9 w-auto" />
          </div>

          <h2 className="text-2xl font-bold mb-2">فراموشی رمز عبور</h2>
          <p className="text-sm text-muted-foreground mb-8">
            ایمیل حساب خود را وارد کنید. اگر در سیستم ثبت شده باشد، لینک بازنشانی برای شما ارسال
            می‌شود.
          </p>

          {sent ? (
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm space-y-3">
              <p className="text-foreground">
                اگر ایمیل <span className="font-mono font-medium">{email}</span> در سیستم باشد،
                پیامی با لینک بازنشانی دریافت می‌کنید. صندوق ورودی و اسپم را بررسی کنید.
              </p>
              <Link
                to="/login"
                className="inline-flex items-center gap-1 text-primary text-sm font-medium hover:underline"
              >
                بازگشت به ورود
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">ایمیل</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  dir="ltr"
                  autoComplete="email"
                  className="w-full rounded-lg border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="you@example.com"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg gradient-primary text-white py-2.5 font-medium text-sm disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="size-4 animate-spin" />}
                ارسال لینک بازنشانی
              </button>
              <Link
                to="/login"
                className="block text-center text-sm text-muted-foreground hover:text-primary"
              >
                بازگشت به ورود
              </Link>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
