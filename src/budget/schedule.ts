export type PlanFrequency = 'once' | 'monthly' | 'weekly' | 'biweekly';
export const frequencyNames: Record<PlanFrequency, string> = { once: 'One-time', monthly: 'Monthly', weekly: 'Weekly', biweekly: 'Bi-weekly' };
export type PlanSchedule =
  | { kind: 'rhythm'; frequency: PlanFrequency; startDate: string }
  | { kind: 'savings'; months: number; monthlyAmount: number; startDate: string };

export function nextScheduleDate(frequency: PlanFrequency, day: number, from = new Date()) {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12);
  if (frequency === 'monthly') {
    if (!Number.isInteger(day) || day < 1 || day > 31) throw new Error('Choose a day from 1 to 31.');
    for (let month = 0; month < 13; month++) {
      const next = new Date(date.getFullYear(), date.getMonth() + month, day, 12);
      if (next.getDate() === day && next >= date) return dateString(next);
    }
  } else if (frequency !== 'once') {
    if (!Number.isInteger(day) || day < 0 || day > 6) throw new Error('Choose a weekday.');
    date.setDate(date.getDate() + (day - date.getDay() + 7) % 7);
  }
  return dateString(date);
}
function dateString(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
export function savingsTotal(monthlyAmount: number, months: number) {
  const total = monthlyAmount * months;
  if (!Number.isInteger(months) || months < 1 || months > 120 || !Number.isSafeInteger(monthlyAmount) || monthlyAmount < 0 || !Number.isSafeInteger(total)) throw new Error('Choose a valid amount and duration.');
  return total;
}
export function savingsEndDate(start: string, months: number) {
  const date = new Date(start + 'T12:00:00');
  const lastDay = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
  return dateString(new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), lastDay), 12));
}
export function validSchedule(value: unknown): value is PlanSchedule {
  if (!value || typeof value !== 'object') return false;
  const item = value as PlanSchedule;
  if (typeof item.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.startDate)) return false;
  const date = new Date(item.startDate + 'T12:00:00');
  if (!Number.isFinite(date.getTime()) || dateString(date) !== item.startDate) return false;
  if (item.kind === 'rhythm') return Object.prototype.hasOwnProperty.call(frequencyNames, item.frequency);
  if (item.kind === 'savings') { try { savingsTotal(item.monthlyAmount, item.months); return true; } catch { return false; } }
  return false;
}
