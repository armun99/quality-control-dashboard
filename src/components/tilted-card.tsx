"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

import { cn } from "@/lib/utils";

/** Lightweight tilt (React Bits–style) — CSS transforms, no spring/glare jank. */

type TiltedCardProps = {
  children: ReactNode;
  className?: string;
  /** Max tilt in degrees */
  rotateAmplitude?: number;
  scaleOnHover?: number;
};

export function TiltedCard({
  children,
  className,
  rotateAmplitude = 8,
  scaleOnHover = 1.02,
}: TiltedCardProps) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const rafRef = useRef(0);
  const targetRef = useRef({ rx: 0, ry: 0, s: 1 });
  const currentRef = useRef({ rx: 0, ry: 0, s: 1 });
  const hoveringRef = useRef(false);

  useEffect(() => {
    if (reduce) return;

    const tick = () => {
      const el = ref.current;
      if (!el) return;

      const cur = currentRef.current;
      const tgt = targetRef.current;
      // Smooth lerp — snappy but never “stuck”
      const ease = 0.18;
      cur.rx += (tgt.rx - cur.rx) * ease;
      cur.ry += (tgt.ry - cur.ry) * ease;
      cur.s += (tgt.s - cur.s) * ease;

      const settled =
        Math.abs(tgt.rx - cur.rx) < 0.01 &&
        Math.abs(tgt.ry - cur.ry) < 0.01 &&
        Math.abs(tgt.s - cur.s) < 0.0005;

      el.style.transform = `rotateX(${cur.rx.toFixed(2)}deg) rotateY(${cur.ry.toFixed(2)}deg) scale(${cur.s.toFixed(3)})`;

      if (!settled || hoveringRef.current) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
        el.style.transform = "rotateX(0deg) rotateY(0deg) scale(1)";
      }
    };

    const startLoop = () => {
      if (!rafRef.current) rafRef.current = requestAnimationFrame(tick);
    };

    const el = ref.current;
    if (!el) return;

    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const ox = (e.clientX - rect.left) / rect.width - 0.5;
      const oy = (e.clientY - rect.top) / rect.height - 0.5;
      targetRef.current.rx = -oy * 2 * rotateAmplitude;
      targetRef.current.ry = ox * 2 * rotateAmplitude;
      startLoop();
    };

    const onEnter = () => {
      hoveringRef.current = true;
      targetRef.current.s = scaleOnHover;
      startLoop();
    };

    const onLeave = () => {
      hoveringRef.current = false;
      targetRef.current = { rx: 0, ry: 0, s: 1 };
      startLoop();
    };

    el.addEventListener("mousemove", onMove, { passive: true });
    el.addEventListener("mouseenter", onEnter);
    el.addEventListener("mouseleave", onLeave);

    return () => {
      el.removeEventListener("mousemove", onMove);
      el.removeEventListener("mouseenter", onEnter);
      el.removeEventListener("mouseleave", onLeave);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [reduce, rotateAmplitude, scaleOnHover]);

  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className="[perspective:800px]">
      <div
        ref={ref}
        className={cn("relative will-change-transform [transform-style:preserve-3d]", className)}
        style={{ transform: "rotateX(0deg) rotateY(0deg) scale(1)" }}
      >
        {children}
      </div>
    </div>
  );
}
