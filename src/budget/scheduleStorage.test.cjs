const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const schedule = require('./schedule.ts');

function harness() {
  let owner = 'account-a', fail = false, readWait = null;
  const values = new Map();
  const storage = {
    getItem: async key => { if (readWait) await readWait; return values.get(key) || null; },
    setItem: async (key, value) => { if (fail) throw new Error('Disk full'); values.set(key, value); },
  };
  const loaded = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(require.resolve('./scheduleStorage.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, { module: loaded, exports: loaded.exports, require(name) {
    if (name === '@react-native-async-storage/async-storage') return storage;
    if (name === '../accountContext') return { requireAccountContext: expected => { if (expected !== owner) throw new Error('Account changed'); return { owner }; } };
    if (name === '../security/accountDataGuard') return { persistAccountData: async (expected, write) => { assert.equal(expected, owner); return write(); } };
    if (name === './schedule') return schedule;
    throw new Error(name);
  } });
  return { ...loaded.exports, values, setOwner: next => { owner = next; }, fail: value => { fail = value; }, wait: value => { readWait = value; } };
}
const rhythm = { kind: 'rhythm', frequency: 'weekly', startDate: '2026-12-07' };

test('concurrent schedule writes preserve both records and isolate accounts', async () => {
  const h = harness();
  await Promise.all([h.savePlanSchedule('account-a', 'budget:1', rhythm), h.savePlanSchedule('account-a', 'ajo:1', rhythm)]);
  assert.equal((await h.loadPlanSchedule('account-a', 'budget:1')).frequency, 'weekly');
  assert.equal((await h.loadPlanSchedule('account-a', 'ajo:1')).frequency, 'weekly');
  h.setOwner('account-b');
  assert.equal(await h.loadPlanSchedule('account-b', 'budget:1'), null);
  await assert.rejects(h.loadPlanSchedule('account-a', 'budget:1'), /Account changed/);
});

test('failed schedule writes do not publish changes and can be retried', async () => {
  const h = harness(); h.fail(true);
  await assert.rejects(h.savePlanSchedule('account-a', 'budget:1', rhythm), /Disk full/);
  assert.equal(h.values.size, 0);
  h.fail(false);
  await h.savePlanSchedule('account-a', 'budget:1', rhythm);
  assert.equal((await h.loadPlanSchedule('account-a', 'budget:1')).frequency, 'weekly');
});

test('account switches during reads prevent the old schedule being returned', async () => {
  const h = harness(); await h.savePlanSchedule('account-a', 'budget:1', rhythm);
  let release; h.wait(new Promise(resolve => { release = resolve; }));
  const result = h.loadPlanSchedule('account-a', 'budget:1');
  h.setOwner('account-b'); release();
  await assert.rejects(result, /Account changed/);
});

test('invalid records are rejected and corrupt storage is not overwritten', async () => {
  const h = harness();
  await assert.rejects(h.savePlanSchedule('account-a', 'budget:1', { ...rhythm, startDate: '2026-02-30' }));
  h.values.set(h.scheduleStorageKey('account-a'), '{broken');
  await assert.rejects(h.savePlanSchedule('account-a', 'budget:1', rhythm));
  assert.equal(h.values.get(h.scheduleStorageKey('account-a')), '{broken');
});
