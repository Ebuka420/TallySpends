const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const domain = require('./buckets.ts');
const ledger = require('./ledger.ts');

// Screen callback tests. Native layout and gestures still need device QA.
function screen(exported, props = {}, options = {}) {
  const values = [], saves = [], routes = [];
  let cursor = 0;
  const hook = initial => {
    const index = cursor++;
    if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
    return [values[index], value => { values[index] = typeof value === 'function' ? value(values[index]) : value; }];
  };
  const ui = new Proxy({}, { get: (_, key) => key === 'ui' || key === 'f' ? {} : key });
  const action = { busy: false, error: '', run: async work => { try { return await work(); } catch (error) { action.error = error.message; } } };
  const buckets = { owner: 'a', snapshot: null, drafts: [], loading: false, error: null, fundingAvailable: false, reload: async () => {}, ...options.buckets };
  const store = { budgetWallet: { userId: 'a', openingBalance: 10000000, backend: {}, budgets: [{ id: 'old-limit', name: 'Old food limit', allocatedAmount: 5000000, spentAmount: 800000 }] } };
  const loaded = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(require.resolve('../../components/' + (options.component || 'BucketScreens.tsx')), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module: loaded, exports: loaded.exports, require(name) {
      if (name === 'react') return { ...React, useState: hook, useRef: initial => hook(() => ({ current: initial }))[0] };
      if (name === 'react/jsx-runtime') return require(name);
      if (name === 'react-native') return ui;
      if (name === '@expo/vector-icons') return { Ionicons: 'Ionicons' };
      if (name === 'expo-router') return { useRouter: () => ({ push: route => routes.push(route), replace: route => routes.push(route), dismissTo: route => routes.push(route) }), useLocalSearchParams: () => options.params || {} };
      if (name === '../src/ThemeExperience') return { useThemeTokens: () => ({}) };
      if (name === '../src/store') return { useAppStore: () => store };
      if (name === '../src/accountContext') return { requireAccountContext: () => { if (options.accountChanged) throw new Error('Account changed'); return { owner: 'a' }; } };
      if (name === '../src/budget/ledger') return ledger;
      if (name === '../src/budget/repository') return { operationId: () => 'draft-1' };
      if (name === '../src/budget/buckets') return domain;
      if (name === '../src/budget/dashboard') return { planningCards: () => ({ ajo: [], joint: [] }) };
      if (name === '../src/feedback/selection') return { selectionFeedback() {} };
      if (name === './BucketSchedule') return { __esModule: true, default: 'BucketSchedule' };
      if (name === '../src/motion/Motion') return ui;
      if (name === '../src/budget/bucketService') return require('./bucketService.ts');
      if (name === '../src/budget/bucketDrafts') return { saveBucketDraft: async (...args) => { if (options.failSave) throw new Error('Disk full'); saves.push(args); } };
      if (name === '../src/budget/useBuckets') return { useBuckets: () => buckets };
      if (name === './PlanningUI') return { ...ui, BudgetDate: 'BudgetDate', PlanningSheet: 'PlanningSheet', usePlanAction: () => action };
      if (name.startsWith('./')) return ui;
      throw new Error(name);
    },
  });
  let tree;
  const render = () => { cursor = 0; tree = loaded.exports[exported](props); return tree; };
  const all = (type, match = () => true) => {
    const found = [];
    const visit = node => {
      if (!node || typeof node !== 'object') return;
      if (node.type === type && match(node.props)) found.push(node.props);
      for (const child of React.Children.toArray(node.props?.children)) visit(child);
    }; visit(tree); return found;
  };
  const find = (type, match) => { const value = all(type, match)[0]; assert.ok(value, 'Missing ' + type); return value; };
  const press = title => { const button = find('BudgetButton', p => p.title === title); assert.ok(!button.disabled, title + ' is disabled'); button.onPress(); render(); };
  render(); return { render, find, all, press, saves, routes, buckets, action };
}
const plan = { id: 'draft-1', name: 'Food', category: 'Food & Dining', period: 'weekly', startDate: '2026-12-05', endDate: '2026-12-11', amountKobo: 5000000, source: 'wallet', status: 'unfunded', updatedAt: '2026-12-05' };

function review(h) {
  h.find('Pressable', p => p.accessibilityLabel === 'Food').onPress(); h.render(); h.press('Continue');
  h.find('BucketSchedule').onChange('weekly', '2026-12-05', ''); h.render();
  h.find('PlanAmountCard').onPress(); h.render(); h.find('AmountPad').onChange('50000'); h.render(); h.find('AmountPad').onDone(); h.render(); h.press('Choose funding source');
  h.find('Pressable', p => p.accessibilityLabel === 'TallySpends wallet').onPress(); h.render(); h.press('Review budget');
}

test('creation keeps frequency with the amount and returns to the budget list after saving', async () => {
  const h = screen('BucketCreationFlow', { owner: 'a' });
  assert.equal(h.find('BudgetButton', p => p.title === 'Continue').disabled, true);
  review(h);
  assert.equal(h.find('PlanSteps').step, 3); assert.equal(h.saves.length, 0);
  assert.equal(h.find('BudgetButton', p => p.title.startsWith('Create & fund')).disabled, true);
  await h.find('BudgetButton', p => p.title === 'Save unfunded draft').onPress();
  assert.equal(h.saves.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(h.saves[0])), ['a', 'draft-1', { name: 'Food', category: 'Food & Dining', period: 'weekly', startDate: '2026-12-05', endDate: '2026-12-11', amountKobo: 5000000, source: 'wallet' }]);
  assert.equal(h.routes[0].pathname, '/budgetspending');
});

test('cancelled keypad and stage back navigation keep committed values without showing scheduling on Add', () => {
  const h = screen('BucketCreationFlow', { owner: 'a', initial: plan });
  h.press('Continue');
  h.find('PlanAmountCard').onPress(); h.render(); h.find('AmountPad').onChange('90000'); h.render();
  h.find('AmountPad').accessory.props.onChange('biweekly', '2026-12-12', ''); h.render();
  h.find('AmountPad').onClose(); h.render();
  assert.equal(h.find('PlanAmountCard').amount, 5000000);
  assert.equal(h.find('BucketSchedule').period, 'weekly');
  h.find('BudgetFrame').onBack(); h.render(); assert.equal(h.find('PlanSteps').step, 0);
  const add = screen('BucketActionSheet', { action: 'Add', name: 'Food', destinations: [], onClose() {} });
  assert.equal(add.all('BudgetDate').length, 0); assert.equal(add.find('AmountPad').accessory, undefined);
  assert.equal(add.find('BudgetButton', p => p.title.startsWith('Add')).disabled, true);
});

test('amount keypad commits its schedule together with the amount and blocks reversed dates', () => {
  const h = screen('BucketCreationFlow', { owner: 'a', initial: plan }); h.press('Continue');
  h.find('PlanAmountCard').onPress(); h.render();
  h.find('AmountPad').accessory.props.onChange('custom', '2026-12-12', '2026-12-11'); h.render();
  assert.equal(h.find('AmountPad').doneDisabled, true);
  h.find('AmountPad').accessory.props.onChange('biweekly', '2026-12-12', ''); h.render();
  h.find('AmountPad').onDone(); h.render();
  assert.equal(h.find('BucketSchedule').period, 'biweekly');
  assert.equal(h.find('BucketSchedule').start, '2026-12-12');
});

test('failed draft saves and changed accounts stay on review without reporting completion', async () => {
  for (const options of [{ failSave: true }, { accountChanged: true }]) {
    const h = screen('BucketCreationFlow', { owner: 'a' }, options); review(h);
    await h.find('BudgetButton', p => p.title === 'Save unfunded draft').onPress(); h.render();
    assert.equal(h.routes.length, 0); assert.equal(h.saves.length, 0); assert.ok(h.action.error);
    assert.equal(h.find('PlanSteps').step, 3);
  }
});

test('list totals exclude drafts and legacy monthly limits; funded cards show actual remaining money', () => {
  const empty = screen('BucketListScreen');
  assert.equal(empty.all('Text', p => p.children === ledger.money(0)).length, 1);
  const bucket = { ...plan, id: 'funded', status: 'active', availableKobo: 4200000, spentKobo: 800000, fundedKobo: 5000000 };
  const h = screen('BucketListScreen', {}, { buckets: { drafts: [plan], snapshot: { buckets: [bucket], entries: [] } } });
  assert.equal(h.all('Text', p => p.children === ledger.money(4200000)).length, 1);
  assert.equal(h.find('FeatureProgress').current, 800000);
  assert.equal(h.all('Pressable', p => p.accessibilityLabel?.startsWith('Review Food draft')).length, 1);
});

test('detail exposes all four actions and only its own server activity', () => {
  const bucket = { ...plan, id: 'funded', status: 'active', availableKobo: 4200000, spentKobo: 800000, fundedKobo: 5000000 };
  const h = screen('BucketDetailsScreen', {}, { params: { id: 'funded' }, buckets: { snapshot: { buckets: [bucket], entries: [{ id: 'one', bucketId: 'funded', kind: 'pay', amountKobo: 800000, description: 'Lunch', occurredAt: '2026-12-05T12:00:00Z' }, { id: 'two', bucketId: 'other', description: 'Not this bucket' }] } } });
  assert.deepEqual(Array.from(h.find('PlanQuickActions').actions, item => item.title), ['Pay', 'Add', 'Move', 'Release']);
  assert.equal(h.all('Text', p => p.children === 'Lunch').length, 1);
  assert.equal(h.all('Text', p => p.children === 'Not this bucket').length, 0);
});

test('custom periods reject reversed dates and custom purposes require a name', () => {
  const h = screen('BucketCreationFlow', { owner: 'a' });
  h.find('Pressable', p => p.accessibilityLabel === 'Custom').onPress(); h.render();
  assert.equal(h.find('BudgetButton', p => p.title === 'Continue').disabled, true);
  h.find('WalletInput').onChange('Holiday'); h.render(); h.press('Continue');
  h.find('BucketSchedule').onChange('custom', '2026-12-10', '2026-12-09'); h.render();
  assert.equal(h.find('BudgetButton', p => p.title === 'Choose funding source').disabled, true);
});

test('Home budget carousel opens the new bucket IDs and never presents old limits as allocated money', () => {
  const props = { wallet: { budgets: [{ id: 'old-limit', status: 'active' }], savings: [] }, theme: {}, people: {}, showBudgets: true };
  const h = screen('PlanningCarousels', props, { component: 'PlanningCarousels.tsx', buckets: { drafts: [plan] } });
  const carousel = h.find('HomeCarousel', p => p.title === 'Budgets');
  assert.equal(carousel.cards.length, 1); assert.equal(carousel.cards[0].id, 'draft-1');
  assert.match(carousel.cards[0].text, /Unfunded draft/);
  carousel.cards[0].onPress(); assert.equal(h.routes[0].params.id, 'draft-1');
});
