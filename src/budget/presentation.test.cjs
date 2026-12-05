const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const ledger = require('./ledger.ts');

// Exercise screen callbacks and persisted draft state without a native renderer.
// Native layout, sheet presentation and device gestures still need device QA.
function screen(file, exported, params = {}, failSchedule = false, props) {
  const values = [], calls = [], routes = [], schedules = [], alerts = [];
  let cursor = 0;
  const hook = initial => {
    const index = cursor++;
    if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
    return [values[index], value => { values[index] = typeof value === 'function' ? value(values[index]) : value; }];
  };
  const state = {
    budgetWallet: { backend: { budgetId: 9, period: '2026-12', totalAmount: 100000, totalSpent: 0, remaining: 100000 }, budgets: [{ id: 'b1', category: 'Food & Dining', name: 'Food', allocatedAmount: 10000, remainingAmount: 10000, spentAmount: 0 }], savings: [], circles: [] },
    transactions: [], transactionFeedState: 'ready', profileTallyTag: 'tester', profileFullName: 'Test Person',
  };
  const ui = new Proxy({}, { get: (_, name) => name === 'ui' || name === 'f' ? {} : name });
  const action = { busy: false, error: '', setError() {}, run: async (work, done) => { const result = await work(); done?.(result); return result; } };
  const router = { dismissTo: route => routes.push(route), replace: route => routes.push(route), push: route => routes.push(route) };
  const loaded = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, '../../components', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module: loaded, exports: loaded.exports, require(name) {
      if (name === 'react') return { ...React, useState: hook, useRef: initial => hook(() => ({ current: initial }))[0] };
      if (name === 'react/jsx-runtime') return require(name);
      if (name === 'react-native') return new Proxy(ui, { get: (target, key) => key === 'Alert' ? { alert: (...args) => alerts.push(args) } : target[key] });
      if (name === '@expo/vector-icons') return { Ionicons: 'Ionicons' };
      if (name === 'expo-router') return { useRouter: () => router, useLocalSearchParams: () => params };
      if (name === '../src/store') return { useAppStore: () => state };
      if (name === '../src/ThemeExperience') return { useThemeTokens: () => ({}) };
      if (name === '../src/budget/ledger') return ledger;
      if (name === '../src/budget/schedule') return require('./schedule.ts');
      if (name === '../src/budget/scheduleStorage') return { savePlanSchedule: async (...args) => { if (failSchedule) throw new Error('Disk full'); schedules.push(args); } };
      if (name === './PlanningDuration') return { __esModule: true, default: 'PlanningDuration' };
      if (name === '../src/transactions/manual') return { manualCategories: ['Food & Dining', 'Transport', 'Other'] };
      if (name === '../src/budget/repository') return {
        operationId: () => 'op',
        runBudgetCommand: async command => { calls.push(command); return state.budgetWallet; },
        runPlanCommand: async command => { calls.push(command); return { createdId: 'p1' }; },
      };
      if (name === './PlanningUI') return { ...ui, BudgetSchedule: 'BudgetSchedule', PlanningSheet: 'PlanningSheet', usePlanAction: () => action };
      if (name.startsWith('./')) return ui;
      throw new Error(name);
    },
  });
  let tree;
  const render = () => { cursor = 0; tree = loaded.exports[exported](props); return tree; };
  const find = (type, match = () => true) => {
    const visit = node => {
      if (!node || typeof node !== 'object') return;
      if (node.type === type && match(node.props)) return node;
      for (const child of React.Children.toArray(node.props?.children)) { const found = visit(child); if (found) return found; }
    };
    const result = visit(tree); assert.ok(result, 'Missing ' + type); return result.props;
  };
  render();
  return { render, find, calls, routes, state, schedules, alerts };
}

test('budget creation keeps amount drafts on cancel, steps back, and only saves after review', async () => {
  const h = screen('BackendBudgetScreens.tsx', 'CreateBudgetScreen');
  h.find('BudgetButton', p => p.title === 'Continue').onPress(); h.render();
  h.find('PlanAmountCard').onPress(); h.render();
  h.find('AmountPad').onChange('200'); h.render();
  h.find('AmountPad').onClose(); h.render();
  assert.equal(h.find('PlanAmountCard').amount, 0);
  h.find('PlanAmountCard').onPress(); h.render();
  h.find('AmountPad').onChange('100'); h.render(); h.find('AmountPad').onDone(); h.render();
  h.find('BudgetButton', p => p.title === 'Review budget').onPress(); h.render();
  assert.equal(h.calls.length, 0);
  h.find('BudgetFrame').onBack(); h.render();
  assert.equal(h.find('PlanAmountCard').amount, 10000);
  h.find('BudgetButton', p => p.title === 'Review budget').onPress(); h.render();
  await h.find('BudgetButton', p => p.title === 'Update budget').onPress();
  assert.equal(h.calls.length, 1); assert.equal(h.calls[0].allocations[0].amount, 10000);
  assert.equal(h.routes[0], '/budgetspending');
});

test('reducing the whole remaining limit uses the supported zero-limit action', async () => {
  const h = screen('BackendBudgetScreens.tsx', 'BudgetDetailsScreen', { id: 'b1' });
  h.find('PlanQuickActions').actions.find(a => a.title === 'Reduce').onPress(); h.render();
  h.find('PlanAmountCard').onPress(); h.render();
  h.find('AmountPad').onChange('100'); h.render(); h.find('AmountPad').onDone(); h.render();
  const save = h.find('BudgetButton', p => p.title === 'Reduce limit');
  assert.equal(save.disabled, false); await save.onPress();
  assert.equal(h.calls[0].type, 'release'); assert.equal(h.calls[0].amount, 10000);
});

test('savings name and target survive review back navigation before server creation', async () => {
  const h = screen('SavingsScreens.tsx', 'CreateSavingsScreen');
  h.find('TextInput').onChangeText('Laptop'); h.render();
  h.find('PlanAmountCard').onPress(); h.render();
  h.find('AmountPad').onChange('500'); h.render(); h.find('AmountPad').onDone(); h.render();
  h.find('BudgetButton', p => p.title === 'Review goal').onPress(); h.render();
  h.find('BudgetFrame').onBack(); h.render();
  assert.equal(h.find('TextInput').value, 'Laptop'); assert.equal(h.find('PlanAmountCard').amount, 50000);
  assert.equal(h.calls.length, 0);
  h.find('BudgetButton', p => p.title === 'Review goal').onPress(); h.render();
  await h.find('BudgetButton', p => p.title === 'Create savings goal').onPress();
  assert.equal(h.calls[0].target, 300000); assert.equal(h.calls[0].initial, 0);
  assert.equal(h.schedules[0][2].months, 6);
  assert.equal(h.routes[0].pathname, '/savingsprogress');
});

test('Ajo setup reviews people and schedule before creating a server-backed circle', async () => {
  const h = screen('AjoScreens.tsx', 'AjoCreate');
  h.find('TextInput').onChangeText('Friends'); h.render();
  h.find('PlanAmountCard').onPress(); h.render();
  h.find('AmountPad').onChange('250'); h.render(); h.find('AmountPad').onDone(); h.render();
  h.find('BudgetSchedule').onChange('weekly', '2026-12-07'); h.render();
  h.find('BudgetButton', p => p.title === 'Continue to people').onPress(); h.render();
  assert.equal(h.find('PlanSteps').step, 1);
  h.find('BudgetButton', p => p.title === 'Review circle').onPress(); h.render();
  assert.equal(h.calls.length, 0);
  await h.find('BudgetButton', p => p.title === 'Create circle').onPress();
  assert.equal(h.calls[0].frequency, 'weekly'); assert.equal(h.calls[0].amount, 25000);
  assert.equal(h.routes[0].pathname, '/ajo');
  assert.equal(h.schedules[0][2].startDate, '2026-12-07');
});

test('cancelling amount entry discards its frequency or duration draft', () => {
  const budget = screen('BackendBudgetScreens.tsx', 'CreateBudgetScreen');
  budget.find('BudgetButton', p => p.title === 'Continue').onPress(); budget.render();
  budget.find('PlanAmountCard').onPress(); budget.render();
  budget.find('AmountPad').accessory.props.onChange('biweekly', '2026-12-10'); budget.render();
  budget.find('AmountPad').onClose(); budget.render();
  assert.equal(budget.find('BudgetSchedule').frequency, 'monthly');
  const savings = screen('SavingsScreens.tsx', 'CreateSavingsScreen');
  savings.find('PlanAmountCard').onPress(); savings.render();
  savings.find('AmountPad').accessory.props.onChange(12); savings.render();
  savings.find('AmountPad').onClose(); savings.render();
  assert.equal(savings.find('PlanningDuration').months, 6);
});

test('monthly savings and duration produce the reviewed server target without duplicate creates on local save failure', async () => {
  const h = screen('SavingsScreens.tsx', 'CreateSavingsScreen', {}, true);
  h.find('TextInput').onChangeText('Laptop'); h.render();
  h.find('PlanAmountCard').onPress(); h.render();
  h.find('AmountPad').onChange('5808'); h.render();
  h.find('AmountPad').accessory.props.onChange(12); h.render();
  h.find('AmountPad').onDone(); h.render();
  h.find('BudgetButton', p => p.title === 'Review goal').onPress(); h.render();
  assert.equal(h.find('PlanAmountCard').amount, 6969600);
  await h.find('BudgetButton', p => p.title === 'Create savings goal').onPress();
  assert.equal(h.calls.length, 1); assert.equal(h.calls[0].target, 6969600);
  assert.equal(h.alerts.length, 1); assert.equal(h.routes[0].pathname, '/savingsprogress');
  assert.equal(h.routes[0].params.created, 'p1');
});

test('returning from creation reveals Active savings and resets the list scroll identity', () => {
  const params = {};
  const h = screen('SavingsScreens.tsx', 'SavingsList', params, false, { kind: 'personal' });
  h.find('FeatureTabs', p => p.values.includes('Active')).onChange('Completed'); h.render();
  assert.equal(h.find('FeatureTabs', p => p.values.includes('Active')).selected, 'Completed');
  params.created = 'new-goal'; h.render();
  assert.equal(h.find('FeatureTabs', p => p.values.includes('Active')).selected, 'Active');
  assert.equal(h.find('BudgetFrame').contentKey, 'new-goal');
});

test('returning from circle creation leaves the Completed or Invitations tab for Active', () => {
  const params = {}, h = screen('AjoScreens.tsx', 'AjoList', params);
  h.find('FeatureTabs').onChange('Completed'); h.render();
  assert.equal(h.find('FeatureTabs').selected, 'Completed');
  params.created = 'new-circle'; h.render();
  assert.equal(h.find('FeatureTabs').selected, 'Active');
  assert.equal(h.find('BudgetFrame').contentKey, 'new-circle');
});
