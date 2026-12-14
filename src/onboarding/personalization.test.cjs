const {test,beforeEach}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),ts=require('typescript');const {values,storage}=require('../testStorage.cjs');require.extensions['.ts']=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,p);
let p;beforeEach(()=>{values.clear();delete require.cache[require.resolve('./personalization.ts')];p=require('./personalization.ts');});
test('draft answers persist across restart, skipped questions and transfer to registered owner',async()=>{const owner=p.draftOwner('NEW@example.com');await p.savePersonalization(owner,{goals:['save_money'],stage:'job'});await p.savePersonalization(owner,{stage:'pin'});await p.finishPersonalization('new@example.com','id:1');delete require.cache[require.resolve('./personalization.ts')];const fresh=require('./personalization.ts');const data=await fresh.loadPersonalization('id:1');assert.deepEqual(data.goals,['save_money']);assert.equal(data.employment,null);assert.equal(data.completed,true);assert.equal((await fresh.loadPersonalization(owner)).stage,'pin');});
test('different accounts never inherit goals, employment or completion',async()=>{await p.savePersonalization('id:A',{goals:['save_money'],employment:'student',completed:true});const b=await p.loadPersonalization('id:B');assert.deepEqual(b.goals,[]);assert.equal(b.employment,null);assert.equal(b.completed,false);});
test('new setup starts with birthday while legacy setup keeps its employment progress',async()=>{assert.equal((await p.loadPersonalization('id:new')).stage,'birthday');values.set(p.personalizationKey('id:legacy'),JSON.stringify({version:1,goals:['save_money'],employment:'student',stage:'goals',completed:false}));delete require.cache[require.resolve('./personalization.ts')];p=require('./personalization.ts');assert.equal((await p.loadPersonalization('id:legacy')).stage,'job');});
test('unscoped legacy answers stay intact and never attach to either signed-in account',async()=>{values.set('ts_user',JSON.stringify({userId:1}));values.set('ts_onboarding_goals','["save_money"]');values.set('ts_employment_status','student');assert.deepEqual((await p.loadPersonalization('id:1')).goals,[]);values.set('ts_user',JSON.stringify({userId:2}));assert.deepEqual((await p.loadPersonalization('id:2')).goals,[]);assert.equal(values.get('ts_onboarding_goals'),'["save_money"]');assert.equal(values.get('ts_employment_status'),'student');});
test('concurrent preference writes preserve both answers',async()=>{await Promise.all([p.savePersonalization('id:1',{goals:['stick_to_budget']}),p.savePersonalization('id:1',{employment:'student'})]);assert.equal(p.getPersonalization('id:1').employment,'student');assert.deepEqual(p.getPersonalization('id:1').goals,['stick_to_budget']);});
test('failed persistence preserves prior answers and does not report completion',async()=>{await p.savePersonalization('id:1',{goals:['save_money']});const original=storage.setItem;storage.setItem=async()=>{throw Error('disk');};try{await assert.rejects(p.savePersonalization('id:1',{completed:true}));assert.equal(p.getPersonalization('id:1').completed,false);}finally{storage.setItem=original;}});
test('repeated signup completion cannot overwrite existing account preferences',async()=>{await p.savePersonalization('id:1',{goals:['stick_to_budget']});await p.savePersonalization(p.draftOwner('x@example.com'),{goals:['save_money']});await p.finishPersonalization('x@example.com','id:1');assert.deepEqual(p.getPersonalization('id:1').goals,['stick_to_budget']);});
test('personalization points to real existing features without financial examples',()=>{assert.equal(p.firstStepForGoals(['save_money']).route,'/savingsprogress');assert.equal(p.firstStepForGoals(['stick_to_budget']).route,'/budgetspending');assert.equal(p.firstStepForGoals(['track_spending']).route,'/(tabs)/expenses');});

test('a full birth date persists across reload and stays scoped to its account', async () => {
  await p.savePersonalization('id:birthday', { dateOfBirth: '2000-02-29', stage: 'job' });
  delete require.cache[require.resolve('./personalization.ts')];
  const fresh = require('./personalization.ts');
  assert.equal((await fresh.loadPersonalization('id:birthday')).dateOfBirth, '2000-02-29');
  assert.equal((await fresh.loadPersonalization('id:other')).dateOfBirth, undefined);
});
test('invalid and future birth dates cannot advance setup or overwrite the saved date', async () => {
  await p.savePersonalization('id:birthday', { dateOfBirth: '2000-02-29', stage: 'birthday' });
  for (const dateOfBirth of ['2001-02-29', '2000-13-01', '31', '2999-01-01', '1899-12-31']) {
    await assert.rejects(p.savePersonalization('id:birthday', { dateOfBirth, stage: 'job' }), /valid date of birth/);
    assert.equal(p.getPersonalization('id:birthday').dateOfBirth, '2000-02-29');
    assert.equal(p.getPersonalization('id:birthday').stage, 'birthday');
  }
});
test('skipping a birthday stores no assumed date and keeps existing choices', async () => {
  await p.savePersonalization('id:skip', { stage: 'job', goals: ['save_money'] });
  assert.equal(p.getPersonalization('id:skip').dateOfBirth, undefined);
  assert.deepEqual(p.getPersonalization('id:skip').goals, ['save_money']);
});
