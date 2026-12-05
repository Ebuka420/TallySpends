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
