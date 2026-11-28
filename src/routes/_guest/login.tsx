import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { useAuth, type AppRole, type Profile, type AuthUser } from "@/hooks/use-auth";
import { apiPost } from "@/lib/api";
import { LoginIntro } from "@/components/auth/login-intro";

type LoginMeResponse = {
  user: AuthUser;
  profile: Profile;
  roles: AppRole[];
};

export const Route = createFileRoute("/_guest/login")({
  component: LoginPage,
});

const stagger = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.09, delayChildren: 0.05 },
  },
};

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const },
  },
};

function LoginPage() {
  const navigate = useNavigate();
  const { applySession } = useAuth();
  const [introDone, setIntroDone] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleIntroFinished = useCallback(() => setIntroDone(true), []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      // Login already returns the full session payload — do not poll /api/auth/me again.
      const me = await apiPost<LoginMeResponse>("/api/auth/login", { email, password });
      applySession(me);
      toast.success("ورود با موفقیت انجام شد");
      navigate({ to: "/dashboard", replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "خطایی رخ داد";
      toast.error(
        msg.toLowerCase().includes("credential") || msg.toLowerCase().includes("invalid")
          ? "ایمیل یا رمز عبور اشتباه است"
          : msg,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {!introDone && <LoginIntro onFinished={handleIntroFinished} />}

      <motion.div
        className="min-h-screen flex"
        initial={{ opacity: 0 }}
        animate={{ opacity: introDone ? 1 : 0 }}
        transition={{ duration: 0.4 }}
      >
        <motion.div
          className="hidden lg:flex lg:w-1/2 bg-sidebar text-sidebar-foreground p-12 flex-col gradient-primary relative overflow-hidden"
          initial={{ opacity: 0, x: -40 }}
          animate={introDone ? { opacity: 1, x: 0 } : { opacity: 0, x: -40 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        >
          <motion.div
            className="absolute -top-24 -end-24 size-64 rounded-full bg-white/10 blur-2xl"
            animate={{ scale: [1, 1.08, 1], opacity: [0.3, 0.5, 0.3] }}
            transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.img
            src="/taraz-logo-dark.svg"
            alt="تراز"
            className="h-16 w-auto relative z-10"
            variants={fadeUp}
            custom={0}
            initial="hidden"
            animate={introDone ? "show" : "hidden"}
          />
          <div className="flex-1 flex items-center justify-center text-center text-white relative z-10">
            <motion.h1
              className="text-4xl font-bold leading-snug"
              variants={fadeUp}
              custom={1}
              initial="hidden"
              animate={introDone ? "show" : "hidden"}
            >
              تراز؛
              <br />
              امضای کیفیت پشتیبانی شماست
            </motion.h1>
          </div>
        </motion.div>

        <div className="flex-1 flex items-center justify-center p-6 bg-background">
          <motion.div
            className="w-full max-w-md"
            variants={stagger}
            initial="hidden"
            animate={introDone ? "show" : "hidden"}
          >
            <motion.div className="lg:hidden flex justify-center mb-8" variants={fadeUp}>
              <img src="/taraz-logo.svg" alt="تراز" className="h-9 w-auto" />
            </motion.div>

            <motion.h2 className="text-2xl font-bold mb-2" variants={fadeUp}>
              ورود به حساب
            </motion.h2>
            <motion.p className="text-sm text-muted-foreground mb-8" variants={fadeUp}>
              برای دسترسی به داشبورد وارد شوید
            </motion.p>

            <motion.form onSubmit={handleSubmit} className="space-y-4" variants={fadeUp}>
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
                  className="w-full rounded-lg border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring transition-shadow"
                  placeholder="you@example.com"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium">رمز عبور</label>
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  dir="ltr"
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring transition-shadow"
                  placeholder="••••••••"
                />
              </div>

              <motion.button
                type="submit"
                disabled={loading}
                whileHover={{ scale: loading ? 1 : 1.01 }}
                whileTap={{ scale: loading ? 1 : 0.99 }}
                className="w-full rounded-lg gradient-primary text-white py-2.5 font-medium text-sm disabled:opacity-60 flex items-center justify-center gap-2 shadow-soft hover:opacity-95 transition-opacity"
              >
                {loading && <Loader2 className="size-4 animate-spin" />}
                ورود
              </motion.button>
            </motion.form>
          </motion.div>
        </div>
      </motion.div>
    </>
  );
}
