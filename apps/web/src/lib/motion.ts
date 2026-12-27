import type { Transition } from 'motion/react';

export const MOTION_DURATION = {
  press: 0.1,
  hover: 0.14,
  control: 0.15,
  popover: 0.17,
  card: 0.19,
  page: 0.22,
  sheet: 0.24,
  drawer: 0.24,
  collapse: 0.22,
} as const;

export const MOTION_EASE = {
  out: [0.22, 1, 0.36, 1] as const,
  inOut: [0.4, 0, 0.2, 1] as const,
};

export const MOTION_SPRING = {
  snappy: {
    type: 'spring',
    stiffness: 480,
    damping: 36,
    mass: 0.8,
  } satisfies Transition,
  sheet: {
    type: 'spring',
    stiffness: 400,
    damping: 36,
    mass: 0.9,
  } satisfies Transition,
  gentle: {
    type: 'spring',
    stiffness: 340,
    damping: 32,
    mass: 0.85,
  } satisfies Transition,
};

export const MOTION_TAP = {
  scale: 0.97,
  transition: { duration: MOTION_DURATION.press, ease: MOTION_EASE.out },
};

export const MOTION_TAP_ICON = {
  scale: 0.92,
  transition: { duration: MOTION_DURATION.press, ease: MOTION_EASE.out },
};

export const MOTION_VARIANTS = {
  backdrop: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { duration: MOTION_DURATION.popover, ease: MOTION_EASE.out },
  },
  dialogDesktop: {
    initial: { opacity: 0, scale: 0.97, y: 6 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.97, y: 4 },
    transition: { duration: MOTION_DURATION.sheet, ease: MOTION_EASE.out },
  },
  bottomSheet: {
    initial: { y: '100%' },
    animate: { y: 0 },
    exit: { y: '100%' },
    transition: MOTION_SPRING.sheet,
  },
  popover: {
    initial: { opacity: 0, scale: 0.96, y: -4 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.96, y: -3 },
    transition: { duration: MOTION_DURATION.popover, ease: MOTION_EASE.out },
  },
  drawerLeft: {
    initial: { x: '-100%' },
    animate: { x: 0 },
    exit: { x: '-100%' },
    transition: MOTION_SPRING.sheet,
  },
  drawerRight: {
    initial: { x: '100%' },
    animate: { x: 0 },
    exit: { x: '100%' },
    transition: MOTION_SPRING.sheet,
  },
  moduleView: {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -4 },
    transition: { duration: MOTION_DURATION.page, ease: MOTION_EASE.out },
  },
  cardEnter: {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: MOTION_DURATION.card, ease: MOTION_EASE.out },
  },
  collapse: {
    initial: { height: 0, opacity: 0 },
    animate: { height: 'auto', opacity: 1 },
    exit: { height: 0, opacity: 0 },
    transition: { duration: MOTION_DURATION.collapse, ease: MOTION_EASE.out },
  },
} as const;
