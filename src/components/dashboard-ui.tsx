"use client";

import { type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { type LucideIcon } from "lucide-react";

import { TiltedCard } from "@/components/tilted-card";
import { fadeUpItem } from "@/lib/motion";
import { toPersianDigits } from "@/lib/persian";
import { cn } from "@/lib/utils";

const cardSurface =
  "rounded-2xl bg-card border border-border p-5 shadow-soft hover:shadow-card transition-shadow";

export function KpiCard({
  title,
  value,
  icon: Icon,
  hint,
  accent = "primary",
  to,
  search,
}: {
  title: string;
  value: string | number;
  icon: LucideIcon;
  hint?: string;
  accent?: "primary" | "mint" | "warning" | "danger";
  to?: string;
  search?: Record<string, string | undefined>;
}) {
  const reduce = useReducedMotion();
  const accents = {
    primary: "bg-primary/10 text-primary",
    mint: "bg-secondary text-secondary-foreground",
    warning: "bg-warning/15 text-warning-foreground",
    danger: "bg-destructive/10 text-destructive",
  };

  const body = (
    <>
      <div className="mb-4">
        <div className={`size-11 rounded-xl grid place-items-center ${accents[accent]}`}>
          <Icon className="size-5" />
        </div>
      </div>
      <div className="text-sm text-muted-foreground mb-1">{title}</div>
      <div className="text-2xl font-bold text-foreground">
        {typeof value === "number" ? toPersianDigits(value) : value}
      </div>
      {hint && <div className="text-xs text-muted-foreground mt-2">{hint}</div>}
    </>
  );

  const surfaceClass = cn(
    cardSurface,
    to &&
      "cursor-pointer hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
  );

  const inner = to ? (
    <Link
      to={to}
      search={search}
      className={cn(surfaceClass, "block no-underline text-inherit")}
      aria-label={title}
    >
      {body}
    </Link>
  ) : (
    <div className={surfaceClass}>{body}</div>
  );

  if (reduce) {
    return inner;
  }

  return (
    <motion.div variants={fadeUpItem}>
      <TiltedCard rotateAmplitude={9} scaleOnHover={1.03}>
        {inner}
      </TiltedCard>
    </motion.div>
  );
}

export function SectionCard({
  title,
  action,
  children,
  className = "",
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();

  const inner = (
    <>
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-base">{title}</h3>
        {action}
      </div>
      {children}
    </>
  );

  if (reduce) {
    return <div className={cn(cardSurface, className)}>{inner}</div>;
  }

  // No 3D tilt on section/chart cards — transforms fight Recharts and freeze the UI
  return (
    <motion.div variants={fadeUpItem} className={cn(cardSurface, className)}>
      {inner}
    </motion.div>
  );
}

export function StatusBadge({
  variant,
  children,
}: {
  variant: "success" | "warning" | "danger" | "info" | "muted";
  children: ReactNode;
}) {
  const styles = {
    success: "bg-secondary text-secondary-foreground",
    warning: "bg-warning/15 text-warning-foreground",
    danger: "bg-destructive/10 text-destructive",
    info: "bg-primary/10 text-primary",
    muted: "bg-muted text-muted-foreground",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[variant]}`}
    >
      {children}
    </span>
  );
}
