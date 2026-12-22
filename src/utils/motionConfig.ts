import gsap from "gsap";

export type MotionIntensity = "subtle" | "default" | "expressive";

export const MOTION_EASE = {
  archOut: "expo.out",
  uiOut: "power3.out",
  splitOut: "power4.out",
  flipInOut: "power3.inOut",
  morphInOut: "expo.inOut",
  drawInOut: "power2.inOut",
  fastIn: "power2.in",
  panelIn: "power3.in",
  springModal: "back.out(1.45)",
  springToast: "back.out(1.75)",
  springPop: "back.out(2.4)",
} as const;

export const MOTION_DURATION = {
  micro: 0.15,
  routeExit: 0.18,
  modalClose: 0.2,
  scrimIn: 0.28,
  drawerClose: 0.3,
  pillLead: 0.34,
  pillCross: 0.42,
  flip: 0.48,
  rowEnter: 0.52,
  drawerOpen: 0.56,
  routeEnter: 0.65,
  barMorph: 0.72,
  cardEnter: 0.72,
  barEnter: 0.85,
  counter: 1.05,
} as const;

export const MOTION_STAGGER = {
  row: 0.035,
  card: 0.055,
  spineStep: 0.075,
  maxTableRows: 14,
  maxCards: 12,
} as const;

export function isReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function q(seconds: number, intensity: MotionIntensity = "default"): number {
  if (isReducedMotion()) return 0;
  const scale = intensity === "subtle" ? 0.75 : 1;
  return seconds * scale;
}

/**
 * Asymmetric clip-path liquid indicator for sidebar & mobile tabbar
 */
export function animateClipPathPill(
  container: HTMLElement,
  pill: HTMLElement,
  target: HTMLElement,
  radius = 12,
  intensity: MotionIntensity = "default",
): void {
  const cRect = container.getBoundingClientRect();
  const tRect = target.getBoundingClientRect();
  if (cRect.width === 0 || cRect.height === 0) return;

  const top = Math.max(0, tRect.top - cRect.top);
  const right = Math.max(0, cRect.right - tRect.right);
  const bottom = Math.max(0, cRect.bottom - tRect.bottom);
  const left = Math.max(0, tRect.left - cRect.left);

  const insetValue = `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px round ${radius}px)`;
  const isFirstPaint = pill.dataset.pillInit !== "1";
  pill.dataset.pillInit = "1";

  if (isReducedMotion() || isFirstPaint) {
    gsap.set(pill, { clipPath: insetValue, opacity: 1 });
    return;
  }

  gsap.to(pill, {
    clipPath: insetValue,
    opacity: 1,
    duration: q(MOTION_DURATION.pillLead, intensity),
    ease: MOTION_EASE.archOut,
    overwrite: "auto",
  });
}
