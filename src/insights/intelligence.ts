import { canonicalCategory, money, type Budget } from '../budget/ledger';
import { spendingSummary, type Period } from './summary';

export const insightSections = ['story', 'behaviour', 'categories', 'budgets', 'opportunities', 'progress'] as const;
export type InsightSection = typeof insightSections[number];
export type FinancialInsight = {
  id: string;
  section: InsightSection;
  title: string;
  previewTitle?: string;
  previewText?: string;
  text: string;
  evidence: string[];
  priority: number;
  kind: 'observation' | 'estimate' | 'suggestion';
  metric?: string;
  notificationKey?: string;
};
export type InsightInput = {
  transactions: Parameters<typeof spendingSummary>[0];
  period?: Period;
  now?: Date;
  start?: Date | null;
  end?: Date | null;
  historyLimited?: boolean;
  /** Only supply the current user's overall budgets, never for a bank-only view. */
  budgets?: Budget[];
};
const percent = (value: number) => `${Math.abs(value).toFixed(1)}%`;
const daysBetween = (start: Date, end: Date) => Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000);
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const parseDay = (value: string) => {
  const date = new Date(value + 'T12:00:00');
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime()) && dateKey(date) === value ? date : null;
};

/** Pure, deterministic observations. Amounts and evidence always come from the same summary. */
export function financialIntelligence(input: InsightInput) {
  const now = input.now ?? new Date();
  const data = spendingSummary(input.transactions, input.period ?? 'month', now, input.start, input.end, input.historyLimited);
  const all: FinancialInsight[] = [];
  const add = (section: InsightSection, id: string, title: string, text: string, priority: number, evidence: string[], extra: Partial<FinancialInsight> = {}) => {
    const insight: FinancialInsight = { id, section, title, text, priority, evidence, kind: 'observation', ...extra };
    all.push(insight);
    return insight;
  };
  const source = [`${data.periodLabel}: ${data.expenses.length} expenses, ${data.selected.length - data.expenses.length} income entries.`];
  const coverage = data.historyLimited
    ? 'Only the latest 50 wallet entries are available. Patterns describe these entries; historical comparisons are withheld.'
    : 'Based on recorded activity. Unrecorded transactions and commitments are not included.';
  const comparisonNote = data.comparisonReady
    ? `Compared with ${data.comparisonLabel}, the preceding ${data.days} days.`
    : 'A comparison needs at least 7 days in the selected range and expenses on 3 different days in each period.';
  const currentCategories = data.categories.filter(category => category.amount > 0);
  const leaders = currentCategories.slice(0, 2);
  const leaderAmount = leaders.reduce((sum, category) => sum + category.amount, 0);
  const story = add('story', 'financial-story', 'Your financial story', !data.totalsAvailable
    ? 'These amounts cannot be totalled safely. Refresh your activity before using these insights.'
    : !data.selected.length ? 'There are no recorded transactions in this range. Choose another period or add activity to begin your financial story.'
    : `${money(data.spent)} went out and ${money(data.income)} came in during ${data.periodLabel}. ${leaders.length ? `${leaders.map(category => category.name).join(' and ')} account for ${percent(leaderAmount / data.spent * 100)} of recorded spending. ` : ''}${data.change === 0 ? `Recorded spending matches ${data.comparisonLabel}.` : data.change !== null ? `Spending is ${percent(data.change)} ${data.change < 0 ? 'lower' : 'higher'} than in ${data.comparisonLabel}.` : 'More history will help explain how your spending is changing.'}`,
    15, [...source, comparisonNote, coverage], {
      previewTitle: data.top ? `${data.top.name} leads your recorded spending` : 'Your recorded income at a glance',
      previewText: data.top ? `${money(data.top.amount)} in ${data.top.name}, or ${percent(data.top.amount / data.spent * 100)} of recorded expenses. ${money(data.income)} came in during this period.` : `${money(data.income)} came in during ${data.periodLabel}. No expenses were recorded.`,
    });

  if (data.totalsAvailable) {
    for (const category of data.categories) {
      const change = data.comparisonReady && category.previous > 0 ? (category.amount - category.previous) / category.previous * 100 : null;
      const share = data.spent ? category.amount / data.spent * 100 : 0;
      const changeText = change !== null ? ` ${money(category.previous)} in ${data.comparisonLabel}; ${percent(change)} ${change < 0 ? 'lower' : change > 0 ? 'higher' : 'change'} now.`
        : data.comparisonReady ? ' No spending was recorded for this category in the comparison period.' : 'More history is needed for a reliable comparison.';
      add('categories', `category:${encodeURIComponent(category.name)}`, category.name,
        `${money(category.amount)} across ${category.count} ${category.count === 1 ? 'expense' : 'expenses'}, or ${percent(share)} of this period's spending.${changeText}`,
        change !== null && Math.abs(change) >= 20 ? 65 : 25,
        [comparisonNote, 'Share = category spending ÷ total recorded expenses.', ...source],
        { metric: money(category.amount), previewTitle: change !== null && change !== 0 ? `${category.name} spending is ${change > 0 ? 'up' : 'down'} ${percent(change)}` : `${category.name} spending at a glance`, ...(change !== null && Math.abs(change) >= 20 && Math.abs(category.amount - category.previous) >= 100000
          ? { notificationKey: `category:${encodeURIComponent(category.name)}:${change > 0 ? 'up' : 'down'}` } : {}) });
    }

    const enoughActivity = data.expenses.length >= 5 && new Set(data.expenses.map(tx => tx.dateKey)).size >= 3;
    const frequent = [...currentCategories].sort((a, b) => b.count - a.count || b.amount - a.amount)[0];
    if (enoughActivity && frequent?.count >= 3) {
      add('behaviour', 'frequent-category', `${frequent.name} is your most frequent category`,
        `${frequent.count} of your ${data.expenses.length} expenses were in ${frequent.name}, totalling ${money(frequent.amount)}. ${data.top?.name !== frequent.name ? `${data.top?.name} accounts for the largest amount.` : 'It also accounts for your largest spending total.'}`,
        40, source);
    }
    let weekendDays = 0;
    // Count whole weeks arithmetically; custom ranges need no unbounded day loop.
    weekendDays = Math.floor(data.days / 7) * 2;
    for (let i = 0; i < data.days % 7; i++) if ([0, 6].includes((data.start.getDay() + i) % 7)) weekendDays++;
    const weekend = data.expenses.filter(tx => tx.weekday === 0 || tx.weekday === 6);
    const weekdays = data.expenses.filter(tx => tx.weekday !== 0 && tx.weekday !== 6);
    if (data.days >= 14 && weekend.length >= 3 && weekdays.length >= 3 && new Set(weekend.map(tx => tx.dateKey)).size >= 2 && new Set(weekdays.map(tx => tx.dateKey)).size >= 3) {
      const weekendAverage = Math.round(weekend.reduce((sum, tx) => sum + tx.kobo, 0) / weekendDays);
      const weekdayAverage = Math.round(weekdays.reduce((sum, tx) => sum + tx.kobo, 0) / (data.days - weekendDays));
      const difference = weekdayAverage ? (weekendAverage - weekdayAverage) / weekdayAverage * 100 : 0;
      if (Math.abs(difference) >= 20) add('behaviour', 'weekend-spending', `Daily spending is ${difference > 0 ? 'higher' : 'lower'} on weekends`,
        `Recorded spending averages ${money(weekendAverage)} per weekend day and ${money(weekdayAverage)} per weekday, a ${percent(difference)} difference.`, 60,
        [`${weekendDays} weekend days and ${data.days - weekendDays} weekdays, including days with no recorded expenses.`, ...source]);
    }
    const small = data.expenses.filter(tx => tx.kobo <= 100000);
    if (enoughActivity && small.length >= 5 && small.length / data.expenses.length >= 1 / 3) {
      const total = small.reduce((sum, tx) => sum + tx.kobo, 0);
      add('behaviour', 'small-expenses', 'Small purchases add up', `${small.length} purchases of ${money(100000)} or less total ${money(total)} (${percent(total / data.spent * 100)} of recorded spending).`, 45, source);
      add('opportunities', 'review-small-expenses', 'Try a weekly spending limit', 'Review these smaller purchases and choose a weekly limit that leaves room for essentials.', 30,
        [`${small.length} expenses of ₦1,000 or less in ${data.periodLabel}.`], { kind: 'suggestion' });
    }
    const groups = new Map<string, typeof data.expenses>();
    for (const tx of data.expenses) {
      const vendor = String(tx.vendorName || tx.title || '').trim();
      if (!vendor || /^(purchase|expense|payment|transfer|other|others|income)$/i.test(vendor)) continue;
      const key = `${tx.category}:${vendor.toLowerCase()}`;
      const group = groups.get(key) ?? [];
      group.push(tx);
      groups.set(key, group);
    }
    for (const [key, entries] of groups) {
      const sorted = [...entries].sort((a, b) => a.day - b.day);
      const distinct = new Set(sorted.map(tx => tx.day)).size;
      const flagged = sorted.every(tx => tx.isRecurring === true);
      const gaps = sorted.slice(1).map((tx, index) => tx.day - sorted[index].day);
      const regular = [[6, 8], [13, 15], [26, 33]].some(([min, max]) => gaps.length >= 2 && gaps.every(gap => gap >= min && gap <= max));
      const amounts = sorted.map(tx => tx.kobo);
      const similar = Math.max(...amounts) <= Math.min(...amounts) * 1.1;
      if (!(flagged && distinct >= 2) && !(distinct >= 3 && regular && similar)) continue;
      const latest = sorted[sorted.length - 1], before = sorted[sorted.length - 2];
      const increase = flagged && latest.kobo > before.kobo * 1.1;
      add('behaviour', `recurring:${encodeURIComponent(key)}`, `${flagged ? 'Recurring' : 'Possible recurring'} expense: ${latest.title}`,
        `${entries.length} recorded payments total ${money(entries.reduce((sum, tx) => sum + tx.kobo, 0))}.${increase ? ` The latest is ${money(latest.kobo)}, up from ${money(before.kobo)}.` : ''}${flagged ? ' These entries are marked recurring.' : ' Similar amounts and regular dates suggest a pattern; this is not a confirmed subscription.'}`,
        increase ? 70 : 50, sorted.map(tx => `${tx.dateKey}: ${money(tx.kobo)} · ${tx.title}`));
      add('opportunities', `review-recurring:${encodeURIComponent(key)}`, `Review ${latest.title}`, 'Check whether these repeat payments still fit your plans before the next one is due.', 35, [`Based on ${entries.length} recorded payments.`], { kind: 'suggestion' });
    }
    if (data.change !== null) {
      add('progress', 'spending-progress', data.change < 0 ? 'Recorded spending has eased' : data.change > 0 ? 'Recorded spending has increased' : 'Recorded spending is steady',
        `${money(data.spent)} compared with ${money(data.previousSpent)} in ${data.comparisonLabel}: ${percent(data.change)} ${data.change < 0 ? 'less' : data.change > 0 ? 'more' : 'change'}. A spending change alone does not establish savings or financial wellbeing.`, 55,
        [comparisonNote, 'Change = (current expenses − earlier expenses) ÷ earlier expenses.'],
        { metric: `${percent(data.change)} ${data.change < 0 ? 'less' : data.change > 0 ? 'more' : 'change'}`, ...(Math.abs(data.change) >= 20 && Math.abs(data.spent - data.previousSpent) >= 100000 ? { notificationKey: `spending:${data.change > 0 ? 'up' : 'down'}` } : {}) });
      const countChange = (data.expenses.length - data.previous.length) / data.previous.length * 100;
      if (Math.abs(countChange) >= 20) add('behaviour', 'spending-frequency', `You recorded ${countChange > 0 ? 'more' : 'fewer'} expenses`,
        `${data.expenses.length} expenses in this period compared with ${data.previous.length} in the preceding ${data.days} days. This reflects recorded activity, including any change in how often you log transactions.`, 45, [comparisonNote]);
      if (data.income > 0 && data.previousIncome > 0) add('progress', 'net-flow-progress', 'How your recorded cash flow changed',
        `Income minus expenses is ${money(data.income - data.spent)}, compared with ${money(data.previousIncome - data.previousSpent)} previously. This is recorded net flow, not your account balance or savings.`, 25,
        [`Current income: ${money(data.income)}. Previous income: ${money(data.previousIncome)}.`, comparisonNote]);
    }
  }

  // Budgets use authoritative server totals for their own current period, independent of the date filter.
  const currentDay = dateKey(now);
  for (const budget of input.budgets ?? []) {
    const start = parseDay(budget.startDate), end = budget.endDate ? parseDay(budget.endDate) : null;
    if (budget.status !== 'active' || !start || budget.startDate > currentDay || (budget.endDate && (!end || budget.endDate < currentDay)) ||
      ![budget.allocatedAmount, budget.spentAmount, budget.remainingAmount].every(Number.isSafeInteger) || budget.allocatedAmount <= 0 || budget.spentAmount < 0 || budget.remainingAmount !== budget.allocatedAmount - budget.spentAmount) continue;
    const used = budget.spentAmount / budget.allocatedAmount * 100;
    const remaining = budget.allocatedAmount - budget.spentAmount;
    const state = used >= 100 ? 'over' : used >= 80 ? 'near' : 'remaining';
    const evidence = [`Current budget: ${budget.startDate}${budget.endDate ? ` – ${budget.endDate}` : ' onwards'}.`, 'Uses your saved allocation and server-reported spending across recorded transactions.'];
    add('budgets', `budget:${budget.id}`, used > 100 ? `${budget.name} is over its limit` : used === 100 ? `${budget.name} has reached its limit` : used >= 80 ? `${budget.name} is nearing its limit` : `${budget.name} has room remaining`,
      `${money(budget.spentAmount)} of ${money(budget.allocatedAmount)} used (${percent(used)}). ${remaining >= 0 ? `${money(remaining)} remains.` : `${money(-remaining)} above your allocation.`}`, used >= 100 ? 100 : used >= 80 ? 90 : 20, evidence,
      { metric: `${percent(used)} used`, ...(used >= 80 ? { notificationKey: `budget:${budget.id}:${budget.startDate}:${state}` } : {}) });
    const elapsed = daysBetween(start, now) + 1;
    const length = end ? daysBetween(start, end) + 1 : 0;
    const projected = end && elapsed >= 7 && elapsed < length ? Math.round(budget.spentAmount / elapsed * length) : null;
    if (projected !== null && Number.isSafeInteger(projected) && projected > budget.allocatedAmount && used < 100) {
      add('budgets', `budget-pace:${budget.id}`, `${budget.name} could exceed its limit`,
        `At the recorded average of ${money(Math.round(budget.spentAmount / elapsed))} per day, spending could reach ${money(projected)} by ${budget.endDate}. Upcoming spending may differ.`, 75,
        [...evidence, `Estimate = spending ÷ ${elapsed} elapsed days × ${length} budget days.`], { kind: 'estimate' });
    }
    if (used >= 80 || (projected !== null && projected > budget.allocatedAmount)) add('opportunities', `budget-review:${budget.id}`, `Review your ${budget.name} allocation`,
      'Check upcoming commitments and your remaining category allowance before deciding whether to adjust this limit.', 60, evidence, { kind: 'suggestion' });
  }
  if (data.totalsAvailable && data.expenses.length >= 5 && data.top && input.budgets && !input.budgets.some(b => b.status === 'active' && canonicalCategory(b.category) === canonicalCategory(data.top!.name))) {
    add('opportunities', 'category-limit', `Consider a limit for ${data.top.name}`, `${data.top.name} accounts for ${money(data.top.amount)} of this period's spending and has no active allocation in your current budget. Review essentials before choosing a limit.`, 35, source, { kind: 'suggestion' });
  }
  const ranked = [...all].filter(item => item.id !== story.id).sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const previews = ranked.filter(item => item.section !== 'opportunities' && (item.section !== 'categories' || item.priority >= 65)).slice(0, 4);
  if (!previews.length && data.selected.length && data.totalsAvailable) previews.push(story);
  return { data, story, all, previews, coverage, comparisonNote,
    section: (section: InsightSection) => all.filter(item => item.section === section).sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)) };
}
