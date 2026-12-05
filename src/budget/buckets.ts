import type { PaymentDraft } from '../wallet/api';
import type { PlanningPreview } from './mainPreview';

// All amounts are integer kobo. A draft is NEVER part of the financial snapshot.
export type BucketPeriod = 'once' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'custom';
export type BucketPlan = {
  name: string;
  category: string;
  period: BucketPeriod;
  startDate: string;
  endDate: string;
  amountKobo: number;
  source: 'wallet';
};
export type BucketDraft = BucketPlan & { id: string; updatedAt: string; status: 'unfunded' };
export type MoneyBucket = BucketPlan & {
  id: string;
  status: 'active' | 'closed';
  availableKobo: number;
  fundedKobo: number;
  spentKobo: number;
  updatedAt: string;
};
export type BucketEntry = {
  id: string;
  bucketId: string;
  kind: 'fund' | 'pay' | 'move-in' | 'move-out' | 'release' | 'external-spend' | 'refund';
  amountKobo: number;
  occurredAt: string;
  description: string;
  canonicalTransactionId?: string;
  operationId: string;
};
export type BucketSnapshot = {
  owner: string;
  revision: string;
  currency: 'NGN';
  // Server free balance AFTER reservations; never inferred from category limits.
  freeBalanceKobo: number;
  buckets: MoneyBucket[];
  entries: BucketEntry[];
  // Complete debit attribution index, even when the displayed history is paginated.
  attributions: { canonicalTransactionId: string; bucketId: string }[];
};
export type BucketCommand =
  | { type: 'create-and-fund'; allocations: BucketPlan[] }
  | { type: 'add'; bucketId: string; amountKobo: number; source: 'wallet' }
  | { type: 'move'; bucketId: string; destinationId: string; amountKobo: number }
  | { type: 'release'; bucketId: string; amountKobo: number; destination: 'wallet' }
  | { type: 'pay'; bucketId: string; payment: PaymentDraft }
  | { type: 'attribute'; bucketId: string; canonicalTransactionId: string };

export const bucketPurposes = [
  { name: 'Food', category: 'Food & Dining', icon: 'restaurant-outline' },
  { name: 'Transport', category: 'Transport', icon: 'car-outline' },
  { name: 'Groceries', category: 'Groceries', icon: 'basket-outline' },
  { name: 'Bills', category: 'Bills & Utilities', icon: 'receipt-outline' },
  { name: 'Entertainment', category: 'Entertainment', icon: 'film-outline' },
  { name: 'Shopping', category: 'Shopping', icon: 'bag-handle-outline' },
  { name: 'Custom', category: 'Other', icon: 'create-outline' },
] as const;
export const bucketPeriods: BucketPeriod[] = ['once', 'daily', 'weekly', 'biweekly', 'monthly', 'custom'];
export const periodLabels: Record<BucketPeriod, string> = { once: 'One-time', daily: 'Daily', weekly: 'Weekly', biweekly: 'Bi-weekly', monthly: 'Monthly', custom: 'Custom dates' };

function date(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Choose a valid date.');
  const result = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(result.getTime()) || result.toISOString().slice(0, 10) !== value) throw new Error('Choose a valid date.');
  return result;
}
export function periodEnd(period: BucketPeriod, start: string, customEnd?: string): string {
  const value = date(start);
  if (period === 'once' && !customEnd) return '';
  if (period === 'custom' || period === 'once') {
    date(customEnd || '');
    if (customEnd! < start) throw new Error('The end date must be on or after the start date.');
    return customEnd!;
  }
  if (period === 'weekly' || period === 'biweekly') value.setUTCDate(value.getUTCDate() + (period === 'weekly' ? 6 : 13));
  if (period === 'monthly') {
    // End the day before the next monthly anniversary, clamped at month end.
    const day = value.getUTCDate();
    value.setUTCDate(1); value.setUTCMonth(value.getUTCMonth() + 1);
    const last = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate();
    value.setUTCDate(Math.min(day, last));
    if (day <= last) value.setUTCDate(value.getUTCDate() - 1);
  }
  return value.toISOString().slice(0, 10);
}
function moneyInteger(value: number, positive = false) {
  if (!Number.isSafeInteger(value) || value < (positive ? 1 : 0)) throw new Error('Amounts must be valid whole kobo.');
}
export function validateBucketPlan(plan: BucketPlan) {
  if (typeof plan.name !== 'string' || !plan.name.trim() || plan.name.trim().length > 48) throw new Error('Give your budget a name of up to 48 characters.');
  if (!bucketPurposes.some(item => item.category === plan.category)) throw new Error('Choose a budget purpose.');
  if (!bucketPeriods.includes(plan.period)) throw new Error('Choose a budget period.');
  if (periodEnd(plan.period, plan.startDate, plan.endDate) !== plan.endDate) throw new Error('Check the budget dates.');
  moneyInteger(plan.amountKobo, true);
  if (plan.source !== 'wallet') throw new Error('Choose a supported funding source.');
}
export function validateBucketSnapshot(snapshot: BucketSnapshot, owner: string) {
  if (!snapshot || snapshot.owner !== owner || !snapshot.revision || snapshot.currency !== 'NGN') throw new Error('Could not verify your budget balances.');
  moneyInteger(snapshot.freeBalanceKobo);
  const ids = new Set<string>(), transactions = new Map<string, string>(), entryIds = new Set<string>(), debits = new Set<string>();
  for (const bucket of snapshot.buckets) {
    validateBucketPlan(bucket);
    if (!bucket.id || ids.has(bucket.id) || !['active', 'closed'].includes(bucket.status)) throw new Error('Invalid budget record.');
    ids.add(bucket.id);
    [bucket.availableKobo, bucket.fundedKobo, bucket.spentKobo].forEach(value => moneyInteger(value));
  }
  for (const item of snapshot.attributions) {
    if (!item.canonicalTransactionId || !ids.has(item.bucketId) || transactions.has(item.canonicalTransactionId)) throw new Error('Duplicate or invalid budget transaction attribution.');
    transactions.set(item.canonicalTransactionId, item.bucketId);
  }
  for (const entry of snapshot.entries) {
    if (!entry.id || entryIds.has(entry.id) || !ids.has(entry.bucketId) || !entry.operationId) throw new Error('Invalid budget activity.');
    moneyInteger(entry.amountKobo, true); entryIds.add(entry.id);
    if (entry.kind === 'pay' || entry.kind === 'external-spend') {
      if (!entry.canonicalTransactionId || debits.has(entry.canonicalTransactionId) || transactions.get(entry.canonicalTransactionId) !== entry.bucketId) throw new Error('Duplicate or unverified budget debit.');
      debits.add(entry.canonicalTransactionId);
    }
  }
  return snapshot;
}

/** Validation only. The server must repeat these checks under a ledger lock. */
export function validateBucketCommand(command: BucketCommand, snapshot: BucketSnapshot) {
  if (command.type === 'create-and-fund') {
    if (!command.allocations.length) throw new Error('Add at least one allocation.');
    let total = 0;
    for (const plan of command.allocations) { validateBucketPlan(plan); total += plan.amountKobo; moneyInteger(total, true); }
    if (total > snapshot.freeBalanceKobo) throw new Error('Not enough available wallet money.');
    return;
  }
  const bucket = snapshot.buckets.find(item => item.id === command.bucketId && item.status === 'active');
  if (!bucket) throw new Error('This budget is unavailable.');
  if (command.type === 'attribute') {
    if (!command.canonicalTransactionId.trim()) throw new Error('A verified transaction is required.');
    if (snapshot.attributions.some(item => item.canonicalTransactionId === command.canonicalTransactionId)) throw new Error('This transaction is already assigned to a budget.');
    return; // Amount comes from the canonical server transaction, never the client.
  }
  const amount = command.type === 'pay' ? command.payment.amountKobo : command.amountKobo;
  moneyInteger(amount, true);
  if (amount > (command.type === 'add' ? snapshot.freeBalanceKobo : bucket.availableKobo)) throw new Error('Not enough available money.');
  if (command.type === 'move' && (command.destinationId === bucket.id || !snapshot.buckets.some(item => item.id === command.destinationId && item.status === 'active'))) throw new Error('Choose another active budget.');
}

export type ExternalBucketExpense = {
  canonicalTransactionId: string | null;
  category: string;
  day: string;
  amountKobo: number;
  // Set by the server for a payment already made from a bucket.
  bucketId?: string;
};
/** Suggests attribution; NEVER mutates money or calls the payment endpoint. */
export function proposeBucketAttribution(snapshot: BucketSnapshot, expense: ExternalBucketExpense):
  { state: 'unverified' | 'already-applied' | 'unmatched' } | { state: 'choose'; bucketIds: string[] } | { state: 'ready'; command: Extract<BucketCommand, { type: 'attribute' }> } {
  if (!expense.canonicalTransactionId) return { state: 'unverified' };
  if (snapshot.attributions.some(item => item.canonicalTransactionId === expense.canonicalTransactionId)) return { state: 'already-applied' };
  moneyInteger(expense.amountKobo, true); date(expense.day);
  const candidates = snapshot.buckets.filter(item => item.status === 'active' && item.availableKobo >= expense.amountKobo && item.startDate <= expense.day && (!item.endDate || item.endDate >= expense.day)
    && (expense.bucketId ? item.id === expense.bucketId : item.category === expense.category));
  if (!candidates.length) return { state: 'unmatched' };
  if (candidates.length > 1) return { state: 'choose', bucketIds: candidates.map(item => item.id) };
  return { state: 'ready', command: { type: 'attribute', bucketId: candidates[0].id, canonicalTransactionId: expense.canonicalTransactionId } };
}

export function bucketPreview(snapshot: BucketSnapshot | null, drafts: BucketDraft[], loading: boolean, error: string | null, day: string): PlanningPreview {
  const base = { section: 'budget' as const, count: 0 };
  if (error) return { ...base, state: 'error', title: 'Budgets unavailable', detail: 'Open Budgets to retry.' };
  if (loading) return { ...base, state: 'loading', title: 'Loading your budgets', detail: '' };
  const current = (bucket: MoneyBucket) => bucket.startDate <= day && (!bucket.endDate || bucket.endDate >= day);
  const buckets = (snapshot?.buckets || []).filter(item => item.status === 'active').sort((a, b) => Number(current(b)) - Number(current(a)) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  const bucket = buckets[0];
  if (bucket) return { ...base, state: 'ready', count: buckets.length, title: bucket.name, amount: bucket.availableKobo, amountLabel: 'Available to spend', detail: periodLabels[bucket.period],
    progress: bucket.fundedKobo ? Math.min(1, bucket.spentKobo / bucket.fundedKobo) : 0, progressLabel: 'Spent from this budget' };
  const draft = [...drafts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (draft) return { ...base, state: 'ready', count: drafts.length, title: draft.name, amount: draft.amountKobo, amountLabel: 'Planned amount · Unfunded draft', detail: 'No money allocated yet. Tap to review.' };
  return { ...base, state: 'empty', title: 'Give your spending money a purpose.', detail: 'Create your first budget' };
}
