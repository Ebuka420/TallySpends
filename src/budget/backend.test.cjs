const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const ledger = require('./ledger.ts');
const loaded = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require.resolve('./backend.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
  module: loaded, exports: loaded.exports, require(name) {
    if (name === './ledger') return ledger;
    if (name === './people') return require('./people.ts');
    if (name === '../transactions/manual') return { manualCategories: ['Food & Dining', 'Transport', 'Shopping', 'Bills & Utilities', 'Entertainment', 'Other'] };
    throw new Error(name);
  },
});
const { fetchPlanning, savePlan, saveBudget } = loaded.exports;

test('Ajo decoding keeps optional member photos and ignores unsupported image values', () => {
  const member = { userId: 1, fullName: 'Member One', tallyTag: 'member-one', payoutPosition: 1, contributionStatus: 'Pending', paidAt: null, missedCount: 0 };
  const group = { id: 1, maxMembers: 3, createdAt: '2026-12-05T12:00:00Z' };
  const status = { groupId: 1, name: 'Together', frequency: 'Monthly', isGroupFullyFormed: true, contributionAmount: 45000, currentPeriod: '2026-12', currentPayoutRecipientUserId: 1, members: [
    { ...member, avatarUrl: 'https://example.test/member.jpg' },
    { ...member, userId: 2, tallyTag: 'member-two', payoutPosition: 2, avatarUrl: 'javascript:invalid' },
  ] };
  const result = loaded.exports.decodePlanning('self', 'tester', null, [], [{ group, status }], null);
  assert.equal(result.circles[0].participants[0].avatarUri, 'https://example.test/member.jpg');
  assert.equal(result.circles[0].serverStatus.members[0].avatarUri, 'https://example.test/member.jpg');
  assert.equal(result.circles[0].participants[1].avatarUri, undefined);
});
const response = async path => {
  if (path === '/api/budgets/current/status') return { status: 404, data: null };
  if (path === '/api/savings-goals' || path === '/api/ajo/groups/my') return { status: 200, data: [] };
  if (path === '/api/wallet/balance') return { status: 200, data: { currency: 'NGN', balance: 0, balanceKobo: 0 } };
  throw new Error(path);
};
test('planning loads documented endpoints and preserves a real zero balance', async () => {
  const wallet = await fetchPlanning(response, 'user', 'tag');
  assert.equal(wallet.userId, 'user'); assert.equal(wallet.openingBalance, 0); assert.equal(wallet.savings.length, 0);
  assert.equal(ledger.totals(wallet).available, 0);
  const partial = await fetchPlanning(async path => path === '/api/wallet/balance' ? { status: 200, data: {} } : response(path), 'user', 'tag');
  assert.equal(partial.openingBalance, null); assert.match(partial.planningErrors.balance, /invalid/); assert.equal(partial.planningErrors.budget, undefined);
  const unavailable = await fetchPlanning(async () => ({ status: 503, data: null }), 'user', 'tag');
  assert.equal(unavailable.backend, undefined); assert.equal(Object.keys(unavailable.planningErrors).length, 4);
});
test('saving contributions uses backend naira units without mutating local wallet funds', async () => {
  const wallet = await fetchPlanning(response, 'user', 'tag');
  const calls = [];
  await savePlan(async (path, init) => { calls.push({ path, method: init.method, body: JSON.parse(init.body) }); return { status: 204, data: null }; }, wallet, { type: 'save', id: '7', amount: 1234 });
  assert.equal(calls[0].path, '/api/savings-goals/7/contribute');
  assert.equal(calls[0].method, 'PUT'); assert.equal(calls[0].body.amount, 12.34);
  assert.equal(wallet.openingBalance, 0);
});
test('budget creation uses the returned ID for category requests', async () => {
  const wallet = await fetchPlanning(response, 'user', 'tag'), calls = [];
  await saveBudget(async (path, init) => { calls.push({ path, body: JSON.parse(init.body) }); return { status: path === '/api/budgets' ? 201 : 204, data: path === '/api/budgets' ? 9 : null }; }, wallet, { type: 'allocate', allocations: [{ name: 'Food', category: 'Food & Dining', amount: 1234 }] });
  assert.equal(calls[0].body.totalAmount, 12.34);
  assert.equal(calls[1].path, '/api/budgets/9/categories/1'); assert.equal(calls[1].body.limitAmount, 12.34);
});
test('one failed planning service cannot hide healthy siblings or fabricate money', async () => {
  const wallet = await fetchPlanning(async path => path === '/api/budgets/current/status' ? { status:500,data:null } : response(path), 'user','tag');
  assert.equal(wallet.backend,undefined); assert.match(wallet.planningErrors.budget,/500/);
  assert.equal(wallet.planningErrors.savings,undefined); assert.equal(wallet.planningErrors.ajo,undefined); assert.equal(wallet.openingBalance,0);
});
test('budget partial completion is not classified as a safely retryable rejection', async () => {
  const wallet=await fetchPlanning(response,'user','tag');let calls=0;
  await assert.rejects(saveBudget(async()=>++calls===1?{status:201,data:7}:{status:400,data:null},wallet,{type:'allocate',allocations:[{category:'Food & Dining',amount:100}]}),/Part of this budget was saved/);
  assert.equal(calls,2);
});

test('limit actions change the category, including reducing to zero, without moving wallet money', async () => {
  const wallet = await fetchPlanning(response, 'user', 'tag');
  wallet.backend.budgetId = 9;
  wallet.budgets = [{ id: 'budget-9-category-1', allocatedAmount: 1234 }];
  const calls = [];
  const request = async (path, init) => {
    calls.push({ path, method: init.method, body: JSON.parse(init.body) });
    return { status: 204, data: null };
  };
  await saveBudget(request, wallet, { type: 'add', budgetId: 'budget-9-category-1', amount: 100 });
  await saveBudget(request, wallet, { type: 'release', budgetId: 'budget-9-category-1', amount: 1234 });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.limitAmount, 13.34);
  assert.equal(calls[1].body.limitAmount, 0);
  assert.ok(calls.every(call => call.path === '/api/budgets/9/categories/1' && call.method === 'PUT'));
  assert.equal(wallet.openingBalance, 0);
});
