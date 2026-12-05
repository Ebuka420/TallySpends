const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
const { refreshAfterPayment } = require('./paymentRefresh.ts');

test('a settled payment refreshes wallet state and forces the transaction feed', async () => {
  const calls = [];
  await refreshAfterPayment(
    async () => { calls.push('wallet'); },
    async force => { calls.push(['transactions', force]); return []; },
  );
  assert.deepEqual(calls, ['wallet', ['transactions', true]]);
});

test('payment refresh errors are propagated instead of silently reporting success', async () => {
  let feedRefreshed = false;
  await assert.rejects(
    refreshAfterPayment(
      async () => { throw new Error('wallet refresh failed'); },
      async force => { feedRefreshed = force; },
    ),
    /wallet refresh failed/,
  );
  assert.equal(feedRefreshed, true);
});
