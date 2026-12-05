const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { unlinkBankAccount } = require('./unlink.ts');
test('unlink uses the confirmed account-specific DELETE route and accepts confirmed success', async () => {
  for (const status of [200, 204]) await unlinkBankAccount('17', async (path, init) => {
    assert.equal(path, '/api/bank-accounts/17'); assert.equal(init.method, 'DELETE'); assert.equal(init.body, undefined);
    return { status, data: null };
  });
});
test('unlink rejects invalid IDs, pending responses, failures and rate limits', async () => {
  for (const id of ['0', '-1', '1/../../users/me', 'NaN']) await assert.rejects(unlinkBankAccount(id, () => assert.fail('must not send')));
  for (const status of [202, 400, 401, 404, 429, 500]) await assert.rejects(unlinkBankAccount('17', async () => ({ status, data: null })));
  await assert.rejects(unlinkBankAccount('17', async () => ({ status: 200, data: { success: false } })));
});
