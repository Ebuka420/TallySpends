/** One restrained motion vocabulary. Values are milliseconds / logical points. */
export const MOTION = {
  duration: { press: 80, fast: 160, reveal: 280, page: 320, section: 360, sheet: 280, theme: 320, entrance: 860 },
  stagger: 45,
  ease: [0.22, 1, 0.36, 1] as const,
  spring: { damping: 24, stiffness: 280, mass: 0.8, overshootClamping: true },
  scale: { press: 0.975, control: 0.94, adjacentCard: 0.965 },
  distance: { section: 10, card: 16, sheet: 20, parallax: 5 },
} as const;
export const AUTH_STAGES = { identity: 0, heading: 60, indicators: 110, keypad: 160 } as const;

export const HOME_STAGES = {
  greeting: 0, profile: 25, controls: 55, card: 90, balance: 150,
  deposit: 200, withdraw: 245, transfer: 290, insights: 320,
  planning: 365, savings: 410, budgets: 455, activity: 480, coach: 430, navigation: 80,
} as const;
export type HomeStage = keyof typeof HOME_STAGES;

export function motionProgress(time: number, start: number, duration?: number) {
  "worklet";
  // Worklet closures are restored inside the function body, after parameters.
  // A default parameter reading MOTION throws on the native UI runtime.
  const span = duration ?? MOTION.duration.section;
  const t = Math.max(0, Math.min(1, (time - start) / span));
  return 1 - Math.pow(1 - t, 3);
}

/** Monotone critically damped settling; no oscillation and an exact resting pose. */
export function settledProgress(time: number, start: number) {
  "worklet";
  const t = Math.max(0, Math.min(1, (time - start) / MOTION.duration.section));
  return (1 - (1 + 8 * t) * Math.exp(-8 * t)) / (1 - 9 * Math.exp(-8));
}

export function cardMotion(offset: number, index: number, stride: number, reduced: boolean) {
  "worklet";
  const relative = stride > 0 ? Math.max(-1, Math.min(1, (offset - index * stride) / stride)) : 0;
  return {
    scale: reduced ? 1 : 1 - Math.abs(relative) * (1 - MOTION.scale.adjacentCard),
    parallax: reduced ? 0 : relative * MOTION.distance.parallax,
  };
}

/** Scoped by the provider's authenticated owner key, never by balance/data revisions. */
export function createHomeEntrance() {
  let started = false;
  return {
    claim(unlocked: boolean, homeVisible: boolean) {
      if (started || !unlocked || !homeVisible) return false;
      started = true; return true;
    },
    get started() { return started; },
  };
}
