export type SpotlightRect = { x: number; y: number; width: number; height: number };
export function coachCardLayout(width: number, height: number, topInset: number, bottomInset: number, contentHeight: number, target: SpotlightRect | null) {
  const edge = 16, gap = 18;
  const top = topInset + edge, bottom = height - bottomInset - edge;
  const cardWidth = Math.max(1, Math.min(width - edge * 2, 390));
  if (!target) { const maxHeight = Math.max(1, bottom - top); return { left: (width - cardWidth)/2, width: cardWidth, maxHeight, top: top + Math.max(0, (maxHeight - Math.min(contentHeight,maxHeight))/2) }; }
  const above = Math.max(0, target.y - gap - top), below = Math.max(0, bottom - target.y - target.height - gap);
  const after = below >= contentHeight || below >= above;
  const maxHeight = Math.max(1, after ? below : above);
  return { left: (width - cardWidth)/2, width: cardWidth, maxHeight, top: after ? target.y + target.height + gap : Math.max(top, target.y - gap - Math.min(contentHeight,maxHeight)) };
}
