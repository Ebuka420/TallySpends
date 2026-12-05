export const clampSelection = (index: number, count: number) => Math.max(0, Math.min(Math.max(0, count - 1), index));
export const isSelectionDrag = (dx: number, dy: number, touches: number) => touches === 1 && Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.4;
export function draggedSelection(start: number, dx: number, width: number, count: number, velocity = 0) {
  if (width <= 0 || count < 2) return clampSelection(start, count);
  let next = Math.round(start + dx / width);
  if (next === start && Math.abs(dx) > 12 && Math.abs(velocity) > .35) next += Math.sign(dx);
  return clampSelection(next, count);
}
