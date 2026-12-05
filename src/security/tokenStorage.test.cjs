const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { storage, values, secureValues, secureStorage, platform } = require('../testStorage.cjs');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
const { persistAccountDeletionTombstone } = require('./accountDeletionTombstone.ts');
const KEY = 'ts_session_secure_v1'; const STATE = 'ts_session_storage_state_v1';
const pair = { token: 'synthetic-access', refreshToken: 'synthetic-refresh' };
const originals = { ...secureStorage }; const ordinary = { ...storage };
const reload = () => { delete require.cache[require.resolve('./tokenStorage.ts')]; return require('./tokenStorage.ts'); };
const legacy = () => { values.set('ts_access_token', pair.token); values.set('ts_refresh_token', pair.refreshToken); };
let vault;
beforeEach(() => { values.clear(); secureValues.clear(); vault = reload(); });
afterEach(() => { Object.assign(secureStorage, originals); Object.assign(storage, ordinary); platform.OS = "android"; });
test('migrates and verifies a complete pair before removing plaintext', async () => {
  legacy(); let verified = false;
  secureStorage.getItemAsync = async key => { const result = await originals.getItemAsync(key); if (result) verified = true; return result; };
  storage.multiRemove = async keys => { assert.equal(verified, true); await ordinary.multiRemove(keys); };
  assert.deepEqual(await vault.readStoredSessionTokens(), pair);
  assert.equal(values.has('ts_access_token'), false); assert.equal(values.has('ts_refresh_token'), false);
  assert.deepEqual(await reload().readStoredSessionTokens(), pair);
});
test('failed initial migration keeps legacy credentials for a safe retry and sanitizes errors', async () => {
  legacy(); secureStorage.setItemAsync = async () => { throw new Error(pair.refreshToken); };
  await assert.rejects(vault.readStoredSessionTokens(), e => !e.message.includes(pair.refreshToken));
  assert.equal(values.get('ts_refresh_token'), pair.refreshToken);
  Object.assign(secureStorage, originals);
  assert.deepEqual(await reload().readStoredSessionTokens(), pair);
});
test('unavailable secure storage never returns plaintext credentials', async () => {
  legacy(); secureStorage.isAvailableAsync = async () => false;
  await assert.rejects(vault.readStoredSessionTokens(), /secure session storage/);
});
test('failed legacy cleanup cannot override the authoritative rotated pair', async () => {
  legacy(); storage.multiRemove = async () => { throw new Error('offline'); };
  await vault.readStoredSessionTokens();
  const rotated = { token: 'next', refreshToken: 'next-refresh' };
  await vault.writeStoredSessionTokens(rotated);
  assert.deepEqual(await reload().readStoredSessionTokens(), rotated);
  Object.assign(storage, ordinary); await vault.readStoredSessionTokens();
  assert.equal(values.has('ts_refresh_token'), false);
});
test('logout tombstone blocks stale legacy tokens across restart even when cleanup fails', async () => {
  legacy(); await vault.readStoredSessionTokens(); legacy();
  storage.multiRemove = async () => { throw new Error('failed cleanup'); };
  await vault.clearStoredSessionTokens();
  assert.equal(await reload().readStoredSessionTokens(), null);
  assert.equal(JSON.parse(secureValues.get(KEY)).tokens, null);
});
test('failed secure logout still persists a revocation fence', async () => {
  await vault.writeStoredSessionTokens(pair);
  secureStorage.setItemAsync = async () => { throw new Error('locked'); };
  await assert.rejects(vault.clearStoredSessionTokens());
  assert.equal(await reload().readStoredSessionTokens(), null);
});
test('interrupted rotation cannot reload the previous pair', async () => {
  await vault.writeStoredSessionTokens(pair);
  secureStorage.setItemAsync = async () => { throw new Error('interrupted'); };
  await assert.rejects(vault.writeStoredSessionTokens({ token: 'next', refreshToken: 'next' }));
  assert.equal(await reload().readStoredSessionTokens(), null);
});
test('interruption after secure migration commit resumes without returning legacy tokens', async () => {
  legacy(); storage.setItem = async () => { throw new Error('interrupted'); };
  await assert.rejects(vault.readStoredSessionTokens());
  values.set('ts_access_token', 'stale');
  Object.assign(storage, ordinary);
  assert.deepEqual(await reload().readStoredSessionTokens(), pair);
});
test('missing or corrupt secure record never falls back after migration', async () => {
  await vault.writeStoredSessionTokens(pair); legacy(); secureValues.delete(KEY);
  assert.equal(await reload().readStoredSessionTokens(), null);
  secureValues.set(KEY, 'corrupt'); await assert.rejects(reload().readStoredSessionTokens());
});
test('account switching replaces the whole pair and supports access-only sessions', async () => {
  await vault.writeStoredSessionTokens(pair);
  await vault.writeStoredSessionTokens({ token: 'account-b', refreshToken: null });
  assert.deepEqual(await reload().readStoredSessionTokens(), { token: 'account-b', refreshToken: null });
  assert.equal(values.get(STATE), 'ready');
});
test('migration queued before logout cannot resurrect credentials', async () => {
  legacy(); const read = vault.readStoredSessionTokens(); const logout = vault.clearStoredSessionTokens();
  await read; await logout;
  assert.equal(await reload().readStoredSessionTokens(), null);
});
test('native writes use device-only unlocked protection without biometric prompts', async () => {
  secureStorage.setItemAsync = async (key, value, options) => {
    assert.equal(options.keychainAccessible, secureStorage.WHEN_UNLOCKED_THIS_DEVICE_ONLY);
    assert.equal(options.requireAuthentication, undefined);
    await originals.setItemAsync(key, value);
  };
  await vault.writeStoredSessionTokens(pair);
});

test('web sessions stay in memory and never persist or import plaintext tokens', async () => {
  platform.OS = 'web'; legacy();
  assert.equal(await vault.readStoredSessionTokens(), null);
  await vault.writeStoredSessionTokens(pair);
  assert.deepEqual(await vault.readStoredSessionTokens(), pair);
  assert.equal(secureValues.size, 0); assert.equal(values.has('ts_access_token'), false);
  assert.equal(await reload().readStoredSessionTokens(), null);
});
test('secure logout tombstone still prevents revival when ordinary storage fails', async () => {
  await vault.writeStoredSessionTokens(pair);
  storage.setItem = async () => { throw new Error('unavailable'); };
  await assert.rejects(vault.clearStoredSessionTokens());
  Object.assign(storage, ordinary);
  assert.equal(await reload().readStoredSessionTokens(), null);
});
test('deleted-account tombstone prevents session restoration and removes the cached identity', async () => {
  const owner = 'id:deleted-owner';
  values.set('ts_user', JSON.stringify({ userId: 'deleted-owner', email: 'deleted@example.test' }));
  await vault.writeStoredSessionTokens(pair);
  await persistAccountDeletionTombstone(owner);
  assert.equal(await reload().readStoredSessionTokens(), null);
  assert.equal(values.has('ts_user'), false);
  assert.equal(JSON.parse(secureValues.get(KEY)).tokens, null);
});
