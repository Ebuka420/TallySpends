const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const ts=require('typescript');require('../testStorage.cjs');require.extensions['.ts']=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,p);
const {compressReceipt,receiptUploadBody,requestReceiptText,assertReceiptOcrEnabled,MAX_RECEIPT_BYTES}=require('./ocr.ts');
test('OCR stays off until opted into HTTPS staging and rejects the production API',()=>{assert.throws(()=>assertReceiptOcrEnabled('https://staging.example.com',false));assert.throws(()=>assertReceiptOcrEnabled('http://staging.example.com',true));assert.throws(()=>assertReceiptOcrEnabled('https://tallyspendapi-production.up.railway.app',true));assert.doesNotThrow(()=>assertReceiptOcrEnabled('https://staging.example.com',true));});
test('compression checks actual bytes and retries bounded lower quality/dimensions',async()=>{const steps=[];const result=await compressReceipt(async(s,q)=>{steps.push([s,q]);return new Uint8Array(steps.length===3?900000:1000001);},new AbortController().signal);assert.equal(result.length,900000);assert.deepEqual(steps,[[1600,.7],[1600,.55],[1280,.55]]);await assert.rejects(compressReceipt(async()=>new Uint8Array(1000001),new AbortController().signal),/too large/);});
test('cancelled encoding never proceeds to an upload',async()=>{const c=new AbortController();await assert.rejects(compressReceipt(async()=>{c.abort();return new Uint8Array(100);},c.signal),/cancelled/);});
test('multipart uses one byte-backed JPEG file with a generic filename',async()=>{const original=global.FormData;class Form{constructor(){this.parts=[];}append(...args){this.parts.push(args);}}global.FormData=Form;try{const bytes=new Uint8Array([255,216,255,217]);const form=receiptUploadBody(bytes);assert.equal(form.parts.length,1);assert.equal(form.parts[0][0],'file');assert.equal(form.parts[0][1].name,'receipt.jpg');assert.equal(form.parts[0][1].type,'image/jpeg');assert.deepEqual(await form.parts[0][1].bytes(),bytes);assert.throws(()=>receiptUploadBody(new Uint8Array(MAX_RECEIPT_BYTES+1)));assert.throws(()=>receiptUploadBody(new Uint8Array([1,2,3])));}finally{global.FormData=original;}});
test('backend text and OCR metadata are returned to the existing parser; only HTTP 200 confirms success',async()=>{const body=new FormData();const text='SHOPRITE LEKKI\nTotal: 500';assert.deepEqual(await requestReceiptText(body,async(path,init)=>{assert.equal(path,'/api/receipts/ocr');assert.equal(init.method,'POST');assert.equal(init.body,body);return {status:200,data:{text,lines:['SHOPRITE LEKKI','Total: 500'],processingMs:10}};}),{text,lines:['SHOPRITE LEKKI','Total: 500'],processingMs:10});for(const data of [{},{text:''},{text:'   '}])await assert.rejects(requestReceiptText(body,async()=>({status:200,data})));await assert.rejects(requestReceiptText(body,async()=>({status:202,data:{text}})));});
test('contract errors display messages without automatically retrying',async()=>{for(const status of [400,413,422,429,502,504]){let calls=0;await assert.rejects(requestReceiptText(new FormData(),async()=>{calls++;return {status,data:{code:'test',message:'Safe backend message'}};}),/Safe backend message/);assert.equal(calls,1);}await assert.rejects(requestReceiptText(new FormData(),async()=>({status:404,data:null})),/unavailable/);});
test('OCR uses shared Bearer refresh and preserves multipart boundary ownership',async()=>{const {beginSession}=require('../session.ts');await beginSession();const {createApiRequest}=require('../network.ts');const body=new FormData();let count=0;const request=createApiRequest({token:'old',refreshToken:'r',saveTokens:async()=>{}},new AbortController().signal,async(url,init)=>{if(url.endsWith('/refresh'))return new Response(JSON.stringify({token:'new',refreshToken:'new-r'}),{status:200});count++;assert.equal(init.body,body);assert.equal(init.headers.has('Content-Type'),false);return new Response(JSON.stringify({text:'receipt',lines:['receipt'],processingMs:12}),{status:init.headers.get('Authorization')==='Bearer new'?200:401});});assert.deepEqual(await requestReceiptText(body,request),{text:'receipt',lines:['receipt'],processingMs:12});assert.equal(count,2);});

test('new validation and unavailable errors preserve backend messages',async()=>{
  for(const [status,code] of [[400,'too_many_files'],[400,'invalid_image'],[400,'image_too_large'],[503,'ocr_unavailable']])
    await assert.rejects(requestReceiptText(new FormData(),async()=>({status,data:{code,message:code}})),new RegExp(code));
});
test('Retry-After blocks repeat uploads per account and expires without automatic retry',async()=>{
  const {assertReceiptCooldown}=require('./ocr.ts');const original=Date.now;let now=100000;Date.now=()=>now;
  try{let calls=0;const request=async()=>{calls++;return {status:429,retryAfter:'86400',data:{message:'Daily limit reached'}};};
    await assert.rejects(requestReceiptText(new FormData(),request,'limited-user'),/Daily limit/);
    await assert.rejects(requestReceiptText(new FormData(),request,'limited-user'),/86400 seconds/);assert.equal(calls,1);
    assert.doesNotThrow(()=>assertReceiptCooldown('other-user'));
    now+=86400000;assert.doesNotThrow(()=>assertReceiptCooldown('limited-user'));
  }finally{Date.now=original;}
});
test('network forwards Retry-After without triggering a refresh or retry on 429',async()=>{
  const {beginSession}=require('../session.ts');await beginSession();const {createApiRequest}=require('../network.ts');let calls=0;
  const request=createApiRequest({token:'test',refreshToken:'r',saveTokens:async()=>{}},new AbortController().signal,async()=>{calls++;return new Response(JSON.stringify({message:'Wait'}),{status:429,headers:{'Retry-After':'60'}});});
  assert.equal((await request('/api/receipts/ocr')).retryAfter,'60');assert.equal(calls,1);
});
test('staging profile enables backend OCR without changing preview or production',()=>{
  const config=JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'../../eas.json'),'utf8'));
  assert.equal(config.build.staging.env.EXPO_PUBLIC_API_URL,'https://tallyspendapi-staging.up.railway.app');
  assert.equal(config.build.staging.env.EXPO_PUBLIC_RECEIPT_OCR_ENABLED,'true');
  assert.notEqual(config.build.preview.env.EXPO_PUBLIC_RECEIPT_OCR_ENABLED,'true');
});
