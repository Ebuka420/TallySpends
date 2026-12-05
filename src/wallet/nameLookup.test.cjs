const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

// Small hook harness with controlled effects, timers and network completion.
function harness(file, exportName, dependencies) {
  const states = [], timers = new Map();
  let cursor = 0, previousDeps, cleanup, effect, timerId = 0, cancellations = 0;
  const api = { owner: 'user-a', run: async action => action(async () => ({ status: 200, data: { fullName: 'Confirmed' } })), cancel: () => cancellations++ };
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    },
    useEffect(next, deps) {
      if (!previousDeps || deps.some((value, index) => value !== previousDeps[index])) {
        previousDeps = deps; effect = next;
      }
    },
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports, Error, require: name => name === 'react' ? react : name === '../useApi' ? { useApi: () => api } : dependencies[name],
    setTimeout: callback => { timers.set(++timerId, callback); return timerId; }, clearTimeout: id => timers.delete(id),
  });
  return {
    api,
    render(...args) {
      cursor = 0;
      const output = exports[exportName](...args);
      if (effect) { cleanup?.(); cleanup = effect(); effect = undefined; }
      return output;
    },
    async flush() { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); await new Promise(resolve => setImmediate(resolve)); },
    cancel() { cleanup?.(); },
    get cancellations() { return cancellations; },
  };
}
const accountFile = require.resolve('./useAccountName.ts');
test('account lookup debounces edits, ignores old results and clears names for invalid input', async () => {
  const calls = [];
  const hook = harness(accountFile, 'useAccountName', { './api': { walletApi: { resolveAccount: (bank, number) => new Promise(resolve => calls.push({ bank, number, resolve })) } } });
  hook.render('058', '012'); await hook.flush(); assert.equal(calls.length, 0);
  hook.render('058', '0123456789'); hook.render('057', '0123456789');
  await hook.flush(); assert.equal(calls.length, 1); assert.equal(calls[0].bank, '057');
  hook.render('044', '0123456789'); await hook.flush();
  calls[0].resolve({ accountName: 'Old name' }); await hook.flush();
  assert.equal(hook.render('044', '0123456789').name, null);
  calls[1].resolve({ accountName: 'Current name' }); await hook.flush();
  assert.equal(hook.render('044', '0123456789').name, 'Current name');
  assert.equal(hook.render('044', '').name, null);
  assert.ok(hook.cancellations >= 2);
});
test('failed account lookup retries explicitly and clears when the signed-in owner changes', async () => {
  let calls = 0;
  const hook = harness(accountFile, 'useAccountName', { './api': { walletApi: { resolveAccount: async () => { if (++calls === 1) throw new Error('Unavailable'); return { accountName: 'Confirmed' }; } } } });
  hook.render('058', '0123456789'); await hook.flush();
  let output = hook.render('058', '0123456789'); assert.equal(output.error, 'Unavailable'); output.retry();
  hook.render('058', '0123456789'); await hook.flush();
  assert.equal(hook.render('058', '0123456789').name, 'Confirmed');
  hook.api.owner = null;
  assert.equal(hook.render('058', '0123456789').name, null);
});
test('recipient lookup unwraps backend data, validates input and clears on modal close', async () => {
  let calls = 0;
  const hook = harness(require.resolve('../qr/useRecipientName.ts'), 'useRecipientName', { './api': { qrApi: {
    byTag: async (tag, request) => { calls++; return request('/api/payment-ids/by-tag/' + tag); },
  } } });
  hook.render('abc', true); await hook.flush(); assert.equal(calls, 0);
  hook.render('@example', true); await hook.flush();
  assert.equal(hook.render('@example', true).recipient.fullName, 'Confirmed');
  assert.equal(hook.render('@example', false).recipient, null);
  assert.equal(calls, 1);
});
