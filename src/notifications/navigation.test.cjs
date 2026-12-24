const { test } = require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,p);
const {notificationTarget}=require('./navigation.ts');
test('push navigation requires an account and never trusts URLs or record identifiers',()=>{
  assert.equal(notificationTarget({route:'https://evil.example'},null),null);
  assert.equal(notificationTarget({route:'/settings-security',ownerScope:'B'},'A'),'/notifications');
  assert.equal(notificationTarget({route:'https://evil.example',ownerScope:'A'},'A'),'/notifications');
  assert.equal(notificationTarget({transactionId:'other-account'},'A'),'/notifications');
  assert.equal(notificationTarget({route:'/(tabs)/budget',ownerScope:'A'},'A'),'/(tabs)/budget');
});
test('insight pushes preserve only validated section, account, date and observation parameters', () => {
  const target = notificationTarget({ route: '/insights', ownerScope: 'A', section: 'budgets', insightId: 'budget:food',
    accountId: 'bank-12', startDate: '2026-11-01', endDate: '2026-11-15', url: 'https://elsewhere.example' }, 'A');
  assert.deepEqual(target, { pathname: '/insights', params: { section: 'budgets', insightId: 'budget:food', accountId: 'bank-12', startDate: '2026-11-01', endDate: '2026-11-15' } });
  assert.equal(notificationTarget({ route: '/insights', ownerScope: 'B', section: 'budgets' }, 'A'), '/notifications');
  assert.deepEqual(notificationTarget({ route: '/insights', ownerScope: 'A', section: 'unknown', accountId: '../other', startDate: '2026-02-30', endDate: '2026-11-15' }, 'A'), { pathname: '/insights', params: {} });
});
