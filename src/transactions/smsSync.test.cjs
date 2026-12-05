const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
function harness() {
  const values = new Map(), ack = [], imported = [];
  let nativeOwner = '', messages = [], permission = true, cleanupFails = false;
  const storage = { multiGet: async keys => keys.map(k => [k, values.get(k) ?? null]), multiSet: async entries => entries.forEach(([k,v]) => values.set(k,v)), multiRemove: async keys => keys.forEach(k => values.delete(k)), setItem: async (k,v) => values.set(k,v), removeItem: async k => values.delete(k) };
  const summary = rows => ({ imported: rows.reduce((sum,r) => sum + r.imported,0), duplicates: 0, ignored: 0, unparsed: 0, results: [] });
  const loaded = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(require.resolve('./smsSync.ts'),'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop:true } }).outputText, {
    module: loaded, exports: loaded.exports, AbortController, setTimeout, clearTimeout,
    require(name) {
      if(name === '@react-native-async-storage/async-storage') return { __esModule:true, default:storage };
      if(name === 'react-native') return { Platform:{OS:'android'}, PermissionsAndroid:{PERMISSIONS:{RECEIVE_SMS:'sms'},check:async()=>permission} };
      if(name === '../../modules/tally-sms-reader') return {
        smsReaderAvailable:()=>true,
        configureSmsReader:async (enabled,_consent,_senders,owner)=>{ if(!enabled) messages=[]; nativeOwner=enabled?owner:''; },
        disableSmsReader:async()=>{ if(cleanupFails) throw Error('native cleanup'); messages=[]; nativeOwner=''; },
        clearSmsOwnerData:async owner=>owner===nativeOwner,
        readPendingSms:async owner=>owner===nativeOwner?messages:[],
        acknowledgeSms:async (ids,owner)=>{ assert.equal(owner,nativeOwner); ack.push(...ids); messages=messages.filter(m=>!ids.includes(m.id)); },
      };
      if(name === '../security/accountDataGuard') return {
        assertAccountDataWritable:()=>{},
        persistAccountData:(_owner,write)=>Promise.resolve().then(write),
      };
      if(name === './api') return {smsImportDisplaySummary:summary,formatSmsImportResult:s=>String(s.imported)};
      if(name === './tracking') return { importEligibleBankAlerts:async (request,batch)=>{imported.push(batch.length); await request('/api/sms/import');return {submitted:batch.length,response:{imported:batch.length}}} };
      throw Error(name);
    },
  });
  return {api:loaded.exports,values,ack,imported,queue(n){messages=Array.from({length:n},(_,i)=>({id:String(i),sender:'Bank',body:'Debit NGN100',receivedAt:'2026-11-28T10:00:00Z'}));}, failCleanup(){cleanupFails=true;}, revoke(){permission=false;}};
}
test('manual and foreground SMS sync share one import and record a successful timestamp',async()=>{
  const h=harness();await h.api.enableSmsTracking('A',['Bank']);h.queue(30);
  let release; const gate=new Promise(r=>release=r);
  const a=h.api.syncBankAlerts('A',()=>async()=>gate,async()=>{});
  const b=h.api.syncBankAlerts('A',()=>async()=>{throw Error('second sender');},async()=>{});
  assert.equal(a,b);release();await a;assert.deepEqual(h.imported,[25,5]);assert.equal(h.ack.length,30);
  assert.ok((await h.api.getSmsTrackingState('A')).lastSuccess);assert.equal((await h.api.getSmsTrackingState('B')).enabled,false);
});
test('withdrawal aborts an in-flight sync and prevents the next batch or acknowledgement',async()=>{
  const h=harness();await h.api.enableSmsTracking('A',['Bank']);h.queue(30);
  let release,entered;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  const pending=h.api.syncBankAlerts('A',()=>async()=>{entered();await gate;},async()=>{});
  const rejected=assert.rejects(pending,/stopped/);await started;await h.api.disableSmsTracking();release();await rejected;
  assert.deepEqual(h.imported,[25]);assert.equal(h.ack.length,0);assert.equal((await h.api.getSmsTrackingState('A')).enabled,false);
});
test('failed transaction refresh preserves alerts; cleanup failure remains visible',async()=>{
  const h=harness();await h.api.enableSmsTracking('A',['Bank']);h.queue(1);
  await assert.rejects(h.api.syncBankAlerts('A',()=>async()=>{},async()=>{throw Error('offline');}),/offline/);assert.equal(h.ack.length,0);
  h.failCleanup();await assert.rejects(h.api.disableSmsTracking(),/native cleanup/);
  const state=await h.api.getSmsTrackingState('A');assert.equal(state.enabled,false);assert.equal(state.cleanupRequired,true);
});
test('revoked permission and another account never import the existing queue',async()=>{
  const h=harness();await h.api.enableSmsTracking('A',['Bank']);h.queue(1);
  await assert.rejects(h.api.syncBankAlerts('B',()=>async()=>{},async()=>{}),/this account/);
  h.revoke();await assert.rejects(h.api.syncBankAlerts('A',()=>async()=>{},async()=>{}),/permission/);assert.equal(h.imported.length,0);
});
