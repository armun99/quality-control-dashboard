"use client";

import { motion, useReducedMotion } from "framer-motion";
import { AlertCircle, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

import { fadeInItem, scaleInItem } from "@/lib/motion";

type Common = { className?: string };

export function DataLoading({
  message = "در حال بارگذاری اطلاعات...",
  className = "",
}: Common & { message?: string }) {
  const reduce = useReducedMotion();

  const content = (
    <>
      <Loader2 className="size-6 animate-spin text-primary" />
      <p className="text-sm">{message}</p>
    </>
  );

  if (reduce) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-3 py-12 text-muted-foreground ${className}`}
      >
        {content}
      </div>
    );
  }

  return (
    <motion.div
      className={`flex flex-col items-center justify-center gap-3 py-12 text-muted-foreground ${className}`}
      variants={fadeInItem}
      initial="hidden"
      animate="show"
    >
      {content}
    </motion.div>
  );
}

export function DataError({
  message = "خطا در دریافت اطلاعات",
  hint = "ارتباط با سرور برقرار نشد. اتصال اینترنت یا وضعیت سرور را بررسی کنید.",
  onRetry,
  className = "",
}: Common & { message?: string; hint?: string; onRetry?: () => void }) {
  const reduce = useReducedMotion();

  const content = (
    <>
      <div className="size-10 rounded-full bg-destructive/10 grid place-items-center mb-1">
        <AlertCircle className="size-5 text-destructive" />
      </div>
      <p className="text-sm font-semibold text-foreground">{message}</p>
      <p className="text-xs text-muted-foreground max-w-sm">{hint}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-3 px-4 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity"
        >
          تلاش مجدد
        </button>
      )}
    </>
  );

  if (reduce) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 py-12 text-center ${className}`}
      >
        {content}
      </div>
    );
  }

  return (
    <motion.div
      className={`flex flex-col items-center justify-center gap-2 py-12 text-center ${className}`}
      variants={scaleInItem}
      initial="hidden"
      animate="show"
    >
      {content}
    </motion.div>
  );
}

export function DataEmpty({
  message = "موردی برای نمایش وجود ندارد",
  hint,
  icon,
  className = "",
}: Common & { message?: string; hint?: string; icon?: ReactNode }) {
  const reduce = useReducedMotion();

  const content = (
    <>
      {icon && (
        <div className="size-10 rounded-full bg-muted grid place-items-center mb-1">{icon}</div>
      )}
      <p className="text-sm font-medium text-foreground">{message}</p>
      {hint && <p className="text-xs text-muted-foreground max-w-sm">{hint}</p>}
    </>
  );

  if (reduce) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 py-12 text-center ${className}`}
      >
        {content}
      </div>
    );
  }

  return (
    <motion.div
      className={`flex flex-col items-center justify-center gap-2 py-12 text-center ${className}`}
      variants={fadeInItem}
      initial="hidden"
      animate="show"
    >
      {content}
    </motion.div>
  );
}
