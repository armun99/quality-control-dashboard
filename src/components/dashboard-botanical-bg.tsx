"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { getDashboardWaveUrl } from "@/lib/dashboard-wave-bg";
import { motionTransition } from "@/lib/motion";
import { useTheme } from "@/hooks/use-theme";

/** Soft wave background per page (light mode only). */
export function DashboardBotanicalBg({ pathname }: { pathname: string }) {
  const reduce = useReducedMotion();
  const { theme } = useTheme();
  const waveUrl = getDashboardWaveUrl(pathname);

  if (theme !== "light") return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#F0F8F0]"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={waveUrl}
          className="absolute inset-0"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduce ? undefined : { opacity: 0 }}
          transition={motionTransition}
          style={{
            backgroundImage: `url(${waveUrl})`,
            backgroundSize: "cover",
            backgroundPosition: "center bottom",
            backgroundRepeat: "no-repeat",
          }}
        />
      </AnimatePresence>
    </div>
  );
}
