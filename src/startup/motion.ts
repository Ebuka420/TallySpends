/** Milliseconds from the native-to-React handoff. Initialization never waits on this clock. */
export const LAUNCH = {
  light: "#FFFFFF", dark: "#FFFFFF", formation: 2540, exit: 300,
  walletStart: 220, walletDuration: 1020, claspStart: 850, claspDuration: 620,
  studStart: 1240, detailDuration: 340, rayDuration: 360, complete: 2050,
  wordmarkStart: 1730, wordmarkDuration: 460,
} as const;

export function revealAt(time: number, start: number, duration: number) {
  "worklet";
  const p = Math.max(0, Math.min(1, (time - start) / duration));
  return 1 - Math.pow(1 - p, 3);
}

// Reveal paths expose the original bitmap; they never supply visible logo pixels.
export const WALLET_REVEAL = "M216 114 V101 Q216 65 180 65 H100 Q65 65 65 100 V184 Q65 220 101 220 H181 Q216 220 216 184";
export const CLASP_REVEAL = "M224 121 H173 Q141 121 141 149 Q141 177 173 177 H228 V121";
export const WALLET_CLIP = "M50 54 H195 L229 85 V114 H208 V184 H229 V231 H50 Z";
export const BRAND_DETAILS = [
  { x: 38, y: 190, radius: 9, start: 1250 },
  { x: 32, y: 218, radius: 19, start: 1340 },
  { x: 52, y: 244, radius: 16, start: 1430 },
  { x: 86, y: 254, radius: 9, start: 1520 },
] as const;
export const BRAND_RAYS = [
  { path: "M217 56 L224 33", x: 210, y: 26, width: 21, height: 38, start: 1470 },
  { path: "M237 80 L252 65", x: 230, y: 58, width: 30, height: 30, start: 1580 },
  { path: "M241 104 L264 101", x: 234, y: 94, width: 38, height: 18, start: 1690 },
] as const;
