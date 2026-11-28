import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

const INTRO_MS = 2400;

type LoginIntroProps = {
  onFinished: () => void;
};

export function LoginIntro({ onFinished }: LoginIntroProps) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const done = setTimeout(() => setVisible(false), INTRO_MS);
    return () => clearTimeout(done);
  }, []);

  return (
    <AnimatePresence onExitComplete={onFinished}>
      {visible && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-background"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.55, ease: [0.4, 0, 0.2, 1] }}
        >
          <motion.div
            className="absolute inset-0 gradient-primary opacity-[0.92]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8 }}
          />

          <motion.div
            className="absolute size-[min(90vw,520px)] rounded-full bg-white/10 blur-3xl"
            animate={{ scale: [1, 1.15, 1], opacity: [0.35, 0.55, 0.35] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />

          <motion.div
            className="relative z-10 flex flex-col items-center gap-8 px-6"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="relative">
              <motion.div
                className="absolute -inset-3 rounded-[2rem] border border-white/25"
                initial={{ scale: 0.6, opacity: 0, rotate: -8 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 120, damping: 18, delay: 0.2 }}
              />
              <motion.div
                className="absolute -inset-6 rounded-[2.5rem] border border-dashed border-white/15"
                animate={{ rotate: 360 }}
                transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
              />

              <motion.div
                className="relative flex items-center justify-center rounded-[1.75rem] bg-white/95 backdrop-blur-xl px-10 py-8 shadow-[0_24px_80px_-12px_rgba(0,0,0,0.45)]"
                initial={{ scale: 0.72, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 200, damping: 22, delay: 0.35 }}
              >
                <motion.img
                  src="/taraz-logo.svg"
                  alt="تراز"
                  className="h-14 w-auto"
                  initial={{ filter: "blur(8px)" }}
                  animate={{ filter: "blur(0px)" }}
                  transition={{ delay: 0.5, duration: 0.5 }}
                />
              </motion.div>

              <motion.div
                className="absolute -bottom-1 left-1/2 h-1 w-16 -translate-x-1/2 rounded-full bg-white/60"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: 0.7, duration: 0.5, ease: "easeOut" }}
              />
            </div>

            <motion.div
              className="text-center text-white"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.85, duration: 0.5 }}
            >
              <p className="text-lg font-semibold tracking-wide">پلتفرم کنترل کیفیت</p>
              <p className="mt-1 text-sm text-white/75">تراز</p>
            </motion.div>
          </motion.div>

          <motion.div
            className="absolute bottom-10 left-0 right-0 flex justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.2 }}
          >
            <motion.div className="h-1 w-24 overflow-hidden rounded-full bg-white/20">
              <motion.div
                className="h-full rounded-full bg-white"
                initial={{ width: "0%" }}
                animate={{ width: "100%" }}
                transition={{ duration: INTRO_MS / 1000 - 0.3, ease: "easeInOut", delay: 0.3 }}
              />
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
