const { test } = require('node:test');
const assert = require('node:assert/strict');
const { values, storage } = require('../testStorage.cjs');
const fs = require('node:fs'), ts = require('typescript');
require.extensions['.ts'] = (m, p) => m._compile(ts.transpileModule(fs.readFileSync(p, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, p);
const repo = require('./repository.ts');
const { financialIntelligence } = require('../insights/intelligence.ts');
const now = new Date(2026, 10, 15, 12);
const result = financialIntelligence({ transactions: [], now, budgets: [{ id: 'food', userId: 'A', name: 'Food', category: 'Food',
  allocatedAmount: 100000, spentAmount: 85000, remainingAmount: 15000, startDate: '2026-11-01', endDate: '2026-11-30', period: 'custom', status: 'active' }] });

test('delivery is atomic with inbox actions, retains read state, and receipts survive clearing', async () => {
  repo.setNotificationOwner('A');
  await Promise.all([repo.deliverInsightNotification('A', result, () => true, now), repo.deliverInsightNotification('A', result, () => true, now)]);
  assert.equal(repo.getNotifications().items.length, 1);
  const id = repo.getNotifications().items[0].id;
  await repo.changeNotifications(items => items.map(item => ({ ...item, isUnread: false })));
  await repo.deliverInsightNotification('A', result, () => true, new Date(2026, 10, 17));
  assert.equal(repo.getNotifications().items[0].id, id);
  assert.equal(repo.getNotifications().items[0].isUnread, false);
  await repo.changeNotifications(() => []);
  await repo.deliverInsightNotification('A', result, () => true, new Date(2026, 10, 18));
  assert.deepEqual(repo.getNotifications().items, []);
  assert.equal(JSON.parse(values.get(repo.notificationKey('A'))).insightDelivery.sent.length, 1);
});

test('disabled delivery and owner switches cannot persist or display another user’s observations', async () => {
  repo.setNotificationOwner('B');
  await repo.deliverInsightNotification('B', result, () => false, now);
  assert.equal(values.has(repo.notificationKey('B')), false);
  const getItem = storage.getItem;
  let release, started;
  const reading = new Promise(resolve => { started = resolve; });
  storage.getItem = async key => { if (key === repo.notificationKey('B')) { started(); await new Promise(resolve => { release = resolve; }); } return getItem(key); };
  try {
    const pending = repo.deliverInsightNotification('B', result, () => true, now);
    await reading;
    repo.setNotificationOwner('C');
    release();
    await pending;
    assert.equal(values.has(repo.notificationKey('B')), false);
    assert.equal(values.has(repo.notificationKey('C')), false);
    assert.deepEqual(repo.getNotifications().items, []);
  } finally { storage.getItem = getItem; }
});

test('legacy inbox hydration and edits preserve existing transaction notifications', async () => {
  const item = { id: 'legacy', type: 'transaction', title: 'Recorded', description: 'Saved entry', timestamp: now.toISOString(), isUnread: false };
  values.set(repo.notificationKey('legacy-owner'), JSON.stringify([item]));
  repo.setNotificationOwner('legacy-owner');
  await repo.loadNotifications();
  assert.deepEqual(repo.getNotifications().items, [item]);
  await repo.changeNotifications(items => [...items, { ...item, id: 'second' }]);
  await repo.loadNotifications();
  assert.equal(repo.getNotifications().items.length, 2);
  values.set(repo.notificationKey('legacy-owner'), '{invalid');
  await repo.changeNotifications(() => []);
  assert.match(repo.getNotifications().error, /Couldn't save/);
  assert.equal(values.get(repo.notificationKey('legacy-owner')), '{invalid');
});
