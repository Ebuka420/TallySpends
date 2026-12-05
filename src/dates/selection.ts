export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function parseDateKey(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00`);
  return Number.isFinite(date.getTime()) && dateKey(date) === value ? date : null;
}

export function changeDatePart(date: Date, part: "day" | "month" | "year", value: number): Date {
  const year = part === "year" ? value : date.getFullYear();
  const month = part === "month" ? value : date.getMonth();
  const day = Math.min(part === "day" ? value : date.getDate(), new Date(year, month + 1, 0).getDate());
  return new Date(year, month, day, 12);
}

export function updateDateRange(start: Date, end: Date, edge: "start" | "end", date: Date) {
  if (edge === "start") return { start: date, end: date > end ? date : end };
  return { start: date < start ? date : start, end: date };
}

export function analyticsDateSelection(date: Date, timeframe: "weekly" | "monthly" | "yearly") {
  const anchor = timeframe === "yearly" ? new Date(date.getFullYear(), 0, 1, 12)
    : timeframe === "monthly" ? new Date(date.getFullYear(), date.getMonth(), 1, 12) : date;
  return {
    anchorDate: `${dateKey(anchor)}T12:00:00Z`,
    label: date.toLocaleDateString("en-NG", timeframe === "yearly" ? { year: "numeric" }
      : timeframe === "monthly" ? { month: "short", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" }),
  };
}
