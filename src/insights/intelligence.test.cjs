const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), ts = require('typescript');
require.extensions['.ts'] = (m, p) => m._compile(ts.transpileModule(fs.readFileSync(p, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, p);
const { financialIntelligence } = require('./intelligence.ts');
const { spendingSummary } = require('./summary.ts');
const { nextInsightNotification, emptyInsightDelivery } = require('./delivery.ts');
const { insightRoute, insightDestination } = require('./navigation.ts');
const { decodeInbox } = require('../notifications/inbox.ts');
const now = new Date(2026, 10, 15, 12);
const tx = (id, date = '2026-11-10', amount = 100, extra = {}) => ({ id, title: 'Purchase', date, amount, category: 'Food', type: 'expense', ...extra });
const history = () => [tx('a', '2026-11-01', 2000), tx('b', '2026-11-05', 2000), tx('c', '2026-11-10', 2000),
  tx('d', '2026-10-17', 1000), tx('e', '2026-10-20', 1000), tx('f', '2026-10-30', 1000)];
const budget = (extra = {}) => ({ id: 'food', userId: 'A', name: 'Food', category: 'Food', allocatedAmount: 1000000,
  spentAmount: 850000, remainingAmount: 150000, startDate: '2026-11-01', endDate: '2026-11-30', status: 'active', period: 'custom', ...extra });
const run = (transactions = [], extra = {}) => financialIntelligence({ transactions, now, ...extra });

test('stories are data-specific, exact in kobo, and honest when empty or sparse', () => {
  const empty = run();
  assert.match(empty.story.text, /no recorded transactions/);
  assert.deepEqual(empty.previews, []);
  const result = run([tx('a', undefined, .1), tx('b', undefined, .2), tx('pay', undefined, 100, { type: 'income' })]);
  assert.equal(result.data.spent, 30);
  assert.equal(result.data.income, 10000);
  assert.match(result.story.text, /₦0\.30 went out and ₦100\.00 came in/);
  assert.deepEqual(result.section('progress'), []);
  assert.deepEqual(result.section('behaviour'), []);
  assert.equal(result.previews[0].id, 'financial-story');
});

test('normalisation excludes unsupported, voided, future and foreign-currency rows without merging distinct accounts', () => {
  const records = [tx('good'), tx('good'), tx('good', undefined, 50, { accountId: 'B' }), tx('pending', undefined, 999, { status: 'Pending' }),
    tx('failed', undefined, 999, { status: 'Failed' }), tx('reversed', undefined, 999, { status: 'Reversed' }), tx('original'),
    tx('reversal', undefined, 100, { type: 'income', reversalOf: 'original' }), tx('own', undefined, 999, { isInternalTransfer: true }),
    tx('transfer', undefined, 999, { type: 'transfer' }), tx('foreign', undefined, 999, { currency: 'USD' }),
    tx('bad-date', '2026-11-31'), tx('words', 'yesterday'), tx('future', '2026-11-16'), tx('later-today', '2026-11-15T23:00:00'),
    tx('fraction', undefined, .001), tx('negative', undefined, -1), tx('nan', undefined, NaN)];
  const result = run(records);
  assert.equal(result.data.spent, 15000);
  assert.equal(result.data.selected.length, 2);
  assert.equal(result.data.income, 0);
  assert.equal(result.data.buckets.reduce((sum, b) => sum + b.amount, 0), 15000);
});

test('unsafe totals suppress insights rather than inventing an amount', () => {
  const result = run([tx('a', undefined, 80000000000000), tx('b', undefined, 80000000000000)]);
  assert.equal(result.data.totalsAvailable, false);
  assert.match(result.story.text, /cannot be totalled safely/);
  assert.deepEqual(result.previews, []);
  assert.doesNotMatch(result.data.path, /NaN|Infinity/);
});

test('comparisons use equal calendar windows, traceable category changes and enough distinct dates', () => {
  const result = run(history());
  assert.equal(result.data.change, 100);
  assert.equal(result.data.previousSpent, 300000);
  assert.equal(result.data.days, 15);
  assert.equal(result.data.previousStart.getDate(), 17);
  assert.match(result.section('categories')[0].text, /100\.0% higher/);
  assert.match(result.section('progress')[0].text, /₦6,000\.00 compared with ₦3,000\.00/);
  assert.ok(result.all.every(insight => insight.evidence.length));
  const limited = run(history(), { historyLimited: true });
  assert.equal(limited.data.change, null);
  assert.deepEqual(limited.section('progress'), []);
  assert.match(limited.coverage, /latest 50/);
  const sameDay = run(history().map(t => ({ ...t, date: t.date.startsWith('2026-11') ? '2026-11-01' : '2026-10-17' })));
  assert.equal(sameDay.data.change, null);
});

test('category reductions include a category that disappeared in the current window', () => {
  const result = run(history().map(t => t.id === 'd' ? { ...t, category: 'Transport' } : t));
  const category = result.section('categories').find(item => item.title === 'Transport');
  assert.match(category.text, /₦0\.00/);
  assert.match(category.text, /100\.0% lower/);
});

test('weekend observations compare per-calendar-day averages rather than unequal totals', () => {
  const result = run([tx('a', '2026-11-01', 1000), tx('b', '2026-11-07', 1000), tx('c', '2026-11-08', 1000),
    tx('d', '2026-11-02', 100), tx('e', '2026-11-03', 100), tx('f', '2026-11-04', 100)]);
  const observation = result.section('behaviour').find(item => item.id === 'weekend-spending');
  assert.match(observation.text, /₦600\.00 per weekend day and ₦30\.00 per weekday/);
  assert.match(observation.evidence[0], /5 weekend days and 10 weekdays/);
});

test('small transactions and recurring expenses need evidence and inferred repetition stays tentative', () => {
  const result = run([tx('a', '2026-11-01'), tx('b', '2026-11-02'), tx('c', '2026-11-03'), tx('d', '2026-11-04'), tx('e', '2026-11-05')]);
  assert.ok(result.section('behaviour').some(item => item.id === 'small-expenses'));
  assert.ok(!result.section('behaviour').some(item => item.id.startsWith('recurring:')));
  const regular = run([tx('r1', '2026-11-01', 100, { title: 'Weekly service' }), tx('r2', '2026-11-08', 100, { title: 'Weekly service' }), tx('r3', '2026-11-15', 100, { title: 'Weekly service' })]);
  assert.match(regular.section('behaviour').find(item => item.id.startsWith('recurring:')).text, /not a confirmed subscription/);
  const recurring = run([tx('r1', '2026-11-01', 100, { title: 'Internet', isRecurring: true }), tx('r2', '2026-11-10', 200, { title: 'Internet', isRecurring: true })]);
  assert.match(recurring.section('behaviour')[0].text, /latest is ₦200\.00, up from ₦100\.00/);
});

test('budget intelligence respects authoritative totals, dates, allocations and explicit projections', () => {
  const result = run(history(), { budgets: [budget(), budget({ id: 'archived', status: 'archived' }), budget({ id: 'old', endDate: '2026-10-31' }),
    budget({ id: 'invalid', remainingAmount: 900000 }), budget({ id: 'zero', allocatedAmount: 0 })] });
  assert.equal(result.section('budgets').length, 2);
  assert.equal(result.previews[0].id, 'budget:food');
  assert.match(result.previews[0].text, /₦8,500\.00 of ₦10,000\.00 used \(85\.0%\)/);
  const projection = result.section('budgets').find(item => item.kind === 'estimate');
  assert.match(projection.text, /could reach ₦17,000\.00/);
  assert.match(projection.evidence.join(' '), /15 elapsed days × 30 budget days/);
  assert.equal(run(history()).section('budgets').length, 0);
  const over = run([], { budgets: [budget({ spentAmount: 1200000, remainingAmount: -200000 })] });
  assert.match(over.section('budgets')[0].text, /₦2,000\.00 above/);
});

test('future custom dates never include today or future activity; leap and reversed ranges are valid', () => {
  const future = run([tx('today', '2026-11-15'), tx('future', '2026-12-01')], { period: 'custom', start: new Date(2026, 11, 1), end: new Date(2026, 11, 31) });
  assert.equal(future.data.selected.length, 0);
  const leap = spendingSummary([tx('leap', '2024-02-29')], 'custom', now, new Date(2024, 2, 1), new Date(2024, 1, 28));
  assert.equal(leap.days, 3);
  assert.equal(leap.spent, 10000);
});

test('notification selection is significant, prioritised, rate-limited, and deduplicated after inbox clearing', () => {
  const result = run(history(), { budgets: [budget()] });
  const first = nextInsightNotification(result, emptyInsightDelivery(), now);
  assert.equal(first.notification.referenceId, 'budget:food');
  assert.match(first.notification.route, /section=budgets/);
  assert.equal(nextInsightNotification(result, first.delivery, now), null);
  const cleared = decodeInbox(JSON.stringify({ items: [], insightDelivery: first.delivery }));
  const tomorrow = new Date(2026, 10, 16, 13);
  const second = nextInsightNotification(result, cleared.insightDelivery, tomorrow);
  assert.notEqual(second.notification.id, first.notification.id);
  assert.equal(nextInsightNotification(run([tx('a')]), emptyInsightDelivery(), now), null);
  assert.equal(nextInsightNotification(run(history(), { historyLimited: true }), emptyInsightDelivery(), now), null);
  assert.deepEqual(decodeInbox(JSON.stringify([first.notification])).items, [first.notification]);
  assert.throws(() => decodeInbox('{"items": false}'));
});

test('insight routes encode destinations and reject malformed parameters', () => {
  const route = insightRoute({ section: 'categories', insightId: 'category:Food & Dining', accountId: 'bank:12', startDate: '2026-11-01', endDate: '2026-11-15' });
  const params = Object.fromEntries(new URL('https://local' + route).searchParams);
  assert.equal(params.insightId, 'category:Food & Dining');
  assert.equal(params.accountId, 'bank:12');
  assert.deepEqual(insightDestination({ section: 'evil', accountId: '//host/path', startDate: '2026-02-30', endDate: '2026-12-01' }), {});
});
