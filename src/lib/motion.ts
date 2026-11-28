import type { Transition, Variants } from "framer-motion";

export const motionEase = [0.22, 1, 0.36, 1] as const;

export const motionTransition: Transition = {
  duration: 0.38,
  ease: motionEase,
};

export const motionTransitionFast: Transition = {
  duration: 0.22,
  ease: motionEase,
};

export const pageEnter: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.38, ease: motionEase },
  },
};

export const staggerContainer: Variants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.07, delayChildren: 0.05 },
  },
};

export const fadeUpItem: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: {
    opacity: 1,
    y: 0,
    transition: motionTransition,
  },
};

export const fadeInItem: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: motionTransitionFast,
  },
};

export const scaleInItem: Variants = {
  hidden: { opacity: 0, scale: 0.97 },
  show: {
    opacity: 1,
    scale: 1,
    transition: motionTransition,
  },
};
