const { test } = require('node:test');
const assert = require('node:assert/strict');
const { periodEnd, validateBucketPlan, validateBucketCommand, validateBucketSnapshot, proposeBucketAttribution, bucketPreview } = require('./buckets.ts');
const { bucketService } = require('./bucketService.ts');
const plan = { name: 'Food', category: 'Food & Dining', period: 'monthly', startDate: '2026-12-01', endDate: '2026-12-31', amountKobo: 5000000, source: 'wallet' };
const bucket = { ...plan, id: 'food', status: 'active', availableKobo: 4200000, fundedKobo: 5000000, spentKobo: 800000, updatedAt: '2026-12-05T12:00:00Z' };
const snapshot = () => ({ owner: 'a', revision: '1', currency: 'NGN', freeBalanceKobo: 10000000, buckets: [{ ...bucket }], entries: [], attributions: [] });

test('periods use inclusive dates, month-end clamps and real calendar validation', () => {
  assert.equal(periodEnd('once', '2026-12-05'), '');
  assert.equal(periodEnd('once', '2026-12-05', '2027-02-01'), '2027-02-01');
  assert.equal(periodEnd('biweekly', '2026-12-28'), '2027-01-10');
  assert.equal(periodEnd('daily', '2026-12-05'), '2026-12-05');
  assert.equal(periodEnd('weekly', '2026-12-28'), '2027-01-03');
  assert.equal(periodEnd('monthly', '2026-12-05'), '2027-01-04');
  assert.equal(periodEnd('monthly', '2028-01-31'), '2028-02-29');
  assert.equal(periodEnd('custom', '2026-12-05', '2027-03-09'), '2027-03-09');
  assert.throws(() => periodEnd('daily', '2026-02-30'));
  assert.throws(() => periodEnd('custom', '2026-12-05', '2026-12-04'));
});

test('one-time budgets without an end date remain eligible for transaction matching', () => {
  const state = snapshot(); state.buckets[0] = { ...bucket, period: 'once', endDate: '' };
  assert.doesNotThrow(() => validateBucketPlan(state.buckets[0]));
  assert.equal(proposeBucketAttribution(state, { canonicalTransactionId: 'later', day: '2027-01-12', category: 'Food & Dining', amountKobo: 100 }).state, 'ready');
});

test('plans require supported sources and precise positive amounts', () => {
  assert.doesNotThrow(() => validateBucketPlan(plan));
  for (const update of [{ amountKobo: 0 }, { amountKobo: 1.1 }, { amountKobo: NaN }, { source: 'linked-bank' }, { name: ' ' }, { endDate: '2027-01-10' }]) assert.throws(() => validateBucketPlan({ ...plan, ...update }));
});

test('batch funding supports multiple budgets in the same category and mixed periods', () => {
  const daily = { ...plan, period: 'daily', endDate: plan.startDate };
  assert.doesNotThrow(() => validateBucketCommand({ type: 'create-and-fund', allocations: [plan, daily] }, snapshot()));
  assert.throws(() => validateBucketCommand({ type: 'create-and-fund', allocations: [plan, daily, plan] }, snapshot()), /wallet money/);
  assert.throws(() => validateBucketCommand({ type: 'create-and-fund', allocations: [] }, snapshot()));
});

test('move, release, add and pay guard the correct balance without mutating it', () => {
  const state = snapshot(); state.buckets.push({ ...bucket, id: 'transport' });
  const before = JSON.stringify(state);
  assert.doesNotThrow(() => validateBucketCommand({ type: 'move', bucketId: 'food', destinationId: 'transport', amountKobo: 1000000 }, state));
  assert.doesNotThrow(() => validateBucketCommand({ type: 'release', bucketId: 'food', destination: 'wallet', amountKobo: 4200000 }, state));
  assert.doesNotThrow(() => validateBucketCommand({ type: 'add', bucketId: 'food', source: 'wallet', amountKobo: 6000000 }, state));
  assert.throws(() => validateBucketCommand({ type: 'move', bucketId: 'food', destinationId: 'food', amountKobo: 100 }, state));
  assert.throws(() => validateBucketCommand({ type: 'release', bucketId: 'food', destination: 'wallet', amountKobo: 4200001 }, state));
  assert.throws(() => validateBucketCommand({ type: 'pay', bucketId: 'food', payment: { kind: 'user', paymentId: 'TSP-ABCD-1234', amountKobo: 4200001, note: '' } }, state));
  assert.equal(JSON.stringify(state), before);
});

test('external attribution requires canonical IDs, skips repeats and asks for ambiguous matches', () => {
  const state = snapshot(), expense = { canonicalTransactionId: 'tx-1', category: 'Food & Dining', day: '2026-12-05', amountKobo: 800000 };
  assert.equal(proposeBucketAttribution(state, { ...expense, canonicalTransactionId: null }).state, 'unverified');
  assert.deepEqual(proposeBucketAttribution(state, expense), { state: 'ready', command: { type: 'attribute', bucketId: 'food', canonicalTransactionId: 'tx-1' } });
  state.buckets.push({ ...bucket, id: 'food-2' });
  assert.equal(proposeBucketAttribution(state, expense).state, 'choose');
  assert.equal(proposeBucketAttribution(state, { ...expense, bucketId: 'food-2' }).command.bucketId, 'food-2');
  state.attributions.push({ canonicalTransactionId: 'tx-1', bucketId: 'food' });
  assert.equal(proposeBucketAttribution(state, expense).state, 'already-applied');
  assert.throws(() => validateBucketCommand({ type: 'attribute', bucketId: 'food-2', canonicalTransactionId: 'tx-1' }, state), /already assigned/);
});

test('external attribution never overspends, matches expired periods or falls back from explicit buckets', () => {
  const expense = { canonicalTransactionId: 'tx', category: 'Food & Dining', day: '2026-12-05', amountKobo: 800000 };
  for (const update of [{ amountKobo: 9999999 }, { day: '2027-01-01' }, { bucketId: 'missing' }, { category: 'Transport' }]) assert.equal(proposeBucketAttribution(snapshot(), { ...expense, ...update }).state, 'unmatched');
});

test('snapshots reject wrong owners, duplicate attribution and pay/import double debits', () => {
  const state = snapshot();
  assert.equal(validateBucketSnapshot(state, 'a'), state);
  assert.throws(() => validateBucketSnapshot(state, 'b'));
  state.attributions.push({ canonicalTransactionId: 'tx', bucketId: 'food' });
  const entry = { id: 'entry1', bucketId: 'food', kind: 'pay', amountKobo: 800000, occurredAt: '2026-12-05T12:00:00Z', description: 'Lunch', canonicalTransactionId: 'tx', operationId: 'op' };
  state.entries.push(entry);
  assert.doesNotThrow(() => validateBucketSnapshot(state, 'a'));
  state.entries.push({ ...entry, id: 'entry2', kind: 'external-spend' });
  assert.throws(() => validateBucketSnapshot(state, 'a'), /Duplicate/);
  state.entries.pop(); state.attributions.push({ canonicalTransactionId: 'tx', bucketId: 'food' });
  assert.throws(() => validateBucketSnapshot(state, 'a'), /Duplicate/);
});

test('main card distinguishes empty, draft, funded and failed states', () => {
  const draft = { ...plan, id: 'draft', status: 'unfunded', updatedAt: '2026-12-05' };
  assert.equal(bucketPreview(null, [], false, null, '2026-12-05').state, 'empty');
  assert.match(bucketPreview(null, [draft], false, null, '2026-12-05').amountLabel, /Unfunded/);
  const live = bucketPreview(snapshot(), [draft], false, null, '2026-12-05');
  assert.equal(live.amount, 4200000); assert.equal(live.count, 1); assert.equal(live.progress, .16);
  assert.equal(bucketPreview(snapshot(), [], false, 'Offline', '2026-12-05').state, 'error');
});

test('unconnected production service never creates a successful financial operation', async () => {
  assert.equal(bucketService.available, false);
  assert.equal(await bucketService.read(), null);
  await assert.rejects(bucketService.execute({ idempotencyKey: 'op', expectedRevision: '1', command: { type: 'create-and-fund', allocations: [plan] } }), /not available/);
});
