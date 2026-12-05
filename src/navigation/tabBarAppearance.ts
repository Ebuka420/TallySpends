import { withAlpha, type ThemePalette } from "../theme";

export const TAB_BAR_HEIGHT = 64;
export const TAB_BAR_PADDING = 4;
export const TAB_SELECTION_SIZE = 56;

export function tabBarMetrics(availableWidth: number, count = 5) {
  const width = Math.min(288, availableWidth - 32);
  const tabWidth = (width - TAB_BAR_PADDING * 2) / count;
  const selectionSize = Math.min(TAB_SELECTION_SIZE, tabWidth);
  return { width, tabWidth, selectionSize, selectionTop: (TAB_BAR_HEIGHT - selectionSize) / 2 };
}

const rgb = (hex: string) => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
const hex = (channels: number[]) => "#" + channels.map(value => Math.round(value).toString(16).padStart(2, "0")).join("");
const mix = (from: string, to: string, amount: number) => hex(rgb(from).map((value, index) => value * (1 - amount) + rgb(to)[index] * amount));
function luminance(channels: number[]) {
  return channels.map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }).reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
}
function readableColor(candidates: string[], background: number[], minimum: number) {
  const backdrop = luminance(background);
  const score = (color: string) => {
    const ink = luminance(rgb(color));
    return (Math.max(ink, backdrop) + 0.05) / (Math.min(ink, backdrop) + 0.05);
  };
  return candidates.find(color => score(color) >= minimum)
    ?? [...candidates].sort((a, b) => score(b) - score(a))[0];
}

export function tabBarColors(theme: ThemePalette, shade: number, opacity: number) {
  const level = Number.isFinite(shade) ? Math.max(0, Math.min(1, shade)) : 1;
  const alpha = Number.isFinite(opacity) ? Math.max(0.2, Math.min(1, opacity)) : 1;
  const soft = theme.mode === "dark" ? mix(theme.accent, theme.hero, 0.45) : theme.accentSoft;
  const background = mix(soft, theme.hero, level);
  // Contrast follows the visible colour, including transparency over the page.
  const visible = rgb(background).map((value, index) => value * alpha + rgb(theme.background)[index] * (1 - alpha));
  // Deep theme ink remains legible at intermediate slider positions, where
  // neither the regular accent nor the pale tint may have enough contrast.
  const deepInk = hex(rgb(theme.hero).map(value => value * 0.4));
  const selection = readableColor([theme.accent, theme.accentSoft, theme.hero, theme.onHero, deepInk], visible, 3);
  return {
    background: withAlpha(background, alpha),
    selection,
    active: readableColor([theme.accent, theme.onAccent, theme.hero, theme.onHero, deepInk], rgb(selection), 4.5),
    inactive: readableColor([theme.accent, theme.heroMuted, theme.hero, theme.onHero, deepInk], visible, 3),
  };
}
