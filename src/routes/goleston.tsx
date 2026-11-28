import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { apiPost } from "@/lib/api";

export const Route = createFileRoute("/goleston")({
  component: SignupPage,
});

function SignupPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await apiPost("/api/auth/signup", {
        email,
        password,
        full_name: fullName,
        role: "support_agent",
      });
      toast.success("حساب با موفقیت ایجاد شد");
      navigate({ to: "/dashboard" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "خطایی رخ داد";
      toast.error(
        msg.includes("already") || msg.includes("Conflict") ? "این ایمیل قبلاً ثبت شده" : msg,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      <div className="hidden lg:flex lg:w-1/2 bg-sidebar text-sidebar-foreground p-12 flex-col gradient-primary relative">
        <img src="/taraz-logo-dark.svg" alt="تراز" className="h-16 w-auto" />
        <div className="flex-1 flex items-center justify-center text-center text-white">
          <h1 className="text-4xl font-bold leading-snug">
            تراز؛
            <br />
            امضای کیفیت پشتیبانی شماست
          </h1>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 bg-background">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex justify-center mb-8">
            <img src="/taraz-logo.svg" alt="تراز" className="h-9 w-auto" />
          </div>

          <h2 className="text-2xl font-bold mb-2">ایجاد حساب جدید</h2>
          <p className="text-sm text-muted-foreground mb-8">
            اطلاعات خود را برای ثبت‌نام وارد کنید
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1.5">نام و نام خانوادگی</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="مثلاً علی احمدی"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">ایمیل</label>
              <input
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                dir="ltr"
                inputMode="email"
                autoComplete="email"
                className="w-full rounded-lg border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">رمز عبور</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                dir="ltr"
                className="w-full rounded-lg border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg gradient-primary text-white py-2.5 font-medium text-sm disabled:opacity-60 flex items-center justify-center gap-2 shadow-soft hover:opacity-95 transition-opacity"
            >
              {loading && <Loader2 className="size-4 animate-spin" />}
              ثبت‌نام
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-muted-foreground leading-relaxed">
            حساب جدید با نقش کارشناس پشتیبانی ایجاد می‌شود. مدیر می‌تواند نقش هر کاربر را از صفحه
            مدیریت کاربران تغییر دهد.
          </p>
        </div>
      </div>
    </div>
  );
}
