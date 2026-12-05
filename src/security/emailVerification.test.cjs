const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require('../testStorage.cjs');
require.extensions['.ts'] = (m,p) => m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,p);
const { readEmailStatus, verifyEmailCode, createVerificationResender } = require('./emailVerification.ts');
const memory = () => { const values = new Map(); return { values, getItem: async k => values.get(k) ?? null, setItem: async (k,v) => {values.set(k,v);} }; };
test('status uses the confirmed route and requires an explicit boolean', async () => {
  for (const emailVerified of [true,false]) assert.deepEqual(await readEmailStatus(async path => {assert.equal(path,'/api/auth/verify-email/status');return {status:200,data:{email:'synthetic@example.com',emailVerified}};}),{email:'synthetic@example.com',emailVerified});
  for (const data of [null,{}, {email:'x',emailVerified:'true'}]) await assert.rejects(readEmailStatus(async()=>({status:200,data})));
  await assert.rejects(readEmailStatus(async()=>({status:500,data:{email:'x',emailVerified:true}})));
});
test('verification sends only the six-digit code and requires confirmed success', async () => {
  await verifyEmailCode('123456',async(path,init)=>{assert.equal(path,'/api/auth/verify-email');assert.equal(init.method,'POST');assert.deepEqual(JSON.parse(init.body),{code:'123456'});return {status:200,data:{emailVerified:true}};});
  for (const code of ['','12345','abcdef','1234567']) await assert.rejects(verifyEmailCode(code,async()=>assert.fail('invalid input sent')));
  for (const data of [null,{}, {emailVerified:false}]) await assert.rejects(verifyEmailCode('123456',async()=>({status:200,data})));
});
test('wrong, expired and exhausted-code responses display the supplied backend message',async()=>{
  for(const message of ['Wrong code','Code expired','Too many tries']) await assert.rejects(verifyEmailCode('123456',async()=>({status:400,data:{message}})),e=>e.message===message);
});
test('resend prevents concurrent taps and cooldown survives recreating the service', async()=>{
  const storage=memory();let now=1000;const service=createVerificationResender(storage,()=>now);let release;const wait=new Promise(r=>release=r);let calls=0;
  const first=service.send(async(path,init)=>{calls++;assert.equal(path,'/api/auth/verify-email/send');assert.equal(init.method,'POST');assert.equal(init.body,undefined);await wait;return {status:200,data:null};});
  await assert.rejects(service.send(async()=>assert.fail()));release();await first;assert.equal(calls,1);
  const reopened=createVerificationResender(storage,()=>now);await assert.rejects(reopened.send(async()=>assert.fail()),/wait/);
  now+=60000;await reopened.send(async()=>({status:204,data:null}));
  assert.ok([...storage.values.values()].every(v=>/^\d+$/.test(v)));
});
test('429 displays backend message and applies a minute after the response',async()=>{
  const storage=memory();let now=1000;const service=createVerificationResender(storage,()=>now);
  await assert.rejects(service.send(async()=>{now+=5000;return {status:429,data:{message:'Wait a minute'}};}),/Wait a minute/);
  assert.equal(await service.deadline(),66000);
});
test('uncertain network outcomes keep cooldown and storage failure prevents dispatch',async()=>{
  const storage=memory();const service=createVerificationResender(storage,()=>1000);
  await assert.rejects(service.send(async()=>{throw Error('timeout');}));
  await assert.rejects(createVerificationResender(storage,()=>1001).send(async()=>assert.fail()),/wait/);
  const broken=memory();broken.setItem=async()=>{throw Error('disk');};
  await assert.rejects(createVerificationResender(broken,()=>1000).send(async()=>assert.fail('email sent without guard')));
});
test('all three operations use the existing authenticated request and refresh coordinator',async()=>{
  const {beginSession}=require('../session.ts');await beginSession();
  const {createApiRequest}=require('../network.ts');let refreshes=0;const paths=[];
  const request=createApiRequest({token:'expired',refreshToken:'synthetic-refresh',saveTokens:async()=>{}},new AbortController().signal,async(url,init)=>{
    if(url.endsWith('/auth/refresh')){refreshes++;return new Response(JSON.stringify({token:'current',refreshToken:'next'}),{status:200});}
    paths.push(url);if(init.headers.get('Authorization')!=='Bearer current')return new Response('{}',{status:401});
    const data=url.endsWith('/status')?{email:'synthetic@example.com',emailVerified:false}:url.endsWith('/send')?{}:{emailVerified:true};
    return new Response(JSON.stringify(data),{status:200});
  });
  await readEmailStatus(request);await verifyEmailCode('123456',request);await createVerificationResender(memory()).send(request);
  assert.equal(refreshes,1);assert.equal(paths.length,4);
});
