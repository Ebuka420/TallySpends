const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const domain = require('./buckets.ts');

function harness() {
  let owner = 'a', fail = false, wait = null;
  const values = new Map(), loaded = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(require.resolve('./bucketDrafts.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, {
    module: loaded, exports: loaded.exports, require(name) {
      if (name === '@react-native-async-storage/async-storage') return { getItem: async key => { if (wait) await wait; return values.get(key) || null; }, setItem: async (key, value) => { if (fail) throw new Error('Disk full'); values.set(key, value); } };
      if (name === '../accountContext') return { requireAccountContext: expected => { if (expected !== owner) throw new Error('Account changed'); return { owner }; } };
      if (name === '../security/accountDataGuard') return { persistAccountData: async (expected, write) => { assert.equal(expected, owner); return write(); } };
      if (name === './buckets') return domain;
      throw new Error(name);
    },
  });
  return { ...loaded.exports, values, owner: value => { owner = value; }, fail: value => { fail = value; }, wait: value => { wait = value; } };
}
const plan = { name: 'Food', category: 'Food & Dining', period: 'daily', startDate: '2026-12-05', endDate: '2026-12-05', amountKobo: 5000000, source: 'wallet' };

test('multiple same-category drafts persist independently, retries update and deletes preserve others', async () => {
  const h = harness();
  await Promise.all([h.saveBucketDraft('a', '1', plan), h.saveBucketDraft('a', '2', plan)]);
  await h.saveBucketDraft('a', '1', { ...plan, amountKobo: 6000000 });
  const items = await h.loadBucketDrafts('a');
  assert.equal(items.length, 2); assert.equal(items.find(x => x.id === '1').amountKobo, 6000000);
  assert.equal(items.every(x => x.status === 'unfunded' && x.availableKobo === undefined), true);
  await h.deleteBucketDraft('a', '1'); assert.equal((await h.loadBucketDrafts('a'))[0].id, '2');
});

test('storage failures do not report success or overwrite corrupt drafts', async () => {
  const h = harness(); h.fail(true);
  await assert.rejects(h.saveBucketDraft('a', '1', plan), /Disk full/); assert.equal(h.values.size, 0);
  h.fail(false); await h.saveBucketDraft('a', '1', plan);
  h.values.set(h.bucketDraftsKey('a'), '{broken');
  await assert.rejects(h.saveBucketDraft('a', '2', plan));
  assert.equal(h.values.get(h.bucketDraftsKey('a')), '{broken');
});

test('drafts are account scoped and reject account switches during reads', async () => {
  const h = harness(); await h.saveBucketDraft('a', '1', plan);
  h.owner('b'); assert.equal((await h.loadBucketDrafts('b')).length, 0);
  await assert.rejects(h.loadBucketDrafts('a'), /Account changed/);
  h.owner('a'); let release; h.wait(new Promise(resolve => { release = resolve; }));
  const result = h.loadBucketDrafts('a'); h.owner('b'); release();
  await assert.rejects(result, /Account changed/);
});
