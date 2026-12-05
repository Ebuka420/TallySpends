const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
test('receipt parser regression cases', () => {
  assert.equal(require('./receiptParser.fixtures.ts').runReceiptParserTests(), true);
});

test('engine 2 table trailing tabs preserve receipt parsing',()=>{
 const {parseReceiptText}=require('./receiptParser.ts');
 const plain='SHOPRITE LEKKI\n23/11/2026\nBread 1500.00\nMilk 2500.00\nTOTAL NGN 4000.00';
 const {rawText: original, ...expected}=parseReceiptText(plain);
 const {rawText: tabbed, ...actual}=parseReceiptText(plain.split('\n').map(line=>line+'\t').join('\r\n'));
 assert.deepEqual(actual,expected);
 assert.notEqual(tabbed,original);
 assert.equal(parseReceiptText(plain).totalAmount,4000);
});
