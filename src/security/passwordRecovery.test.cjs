const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require('../testStorage.cjs');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { createPasswordRecoveryClient, RESET_REQUEST_NOTICE, recoveryWaitSeconds } = require('./passwordRecovery.ts');
const { API_URL } = require('../api.ts');
const response = (status = 200, data = {}, retryAfter) => ({ status, headers: new Headers(retryAfter ? { 'Retry-After': retryAfter } : {}), json: async () => data });
const signal = () => new AbortController().signal;
function setup() {
  let now = Date.UTC(2026, 10, 19, 12);
  const values = new Map();
  const storage = { getItem: async key => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); } };
  const clock = () => now;
  return { client: createPasswordRecoveryClient(storage, clock), storage, values, clock, advance: ms => { now += ms; } };
}

test('forgot-password sends only the registered email contract and uses a neutral acknowledgement', async () => {
  const h = setup(), abort = signal();
  const notice = await h.client.requestPasswordReset('  Person@Example.com ', abort, async (url, options) => {
    assert.equal(url, API_URL + '/api/auth/forgot-password');
    assert.deepEqual(JSON.parse(options.body), { email: 'person@example.com' });
    assert.equal(options.method, 'POST'); assert.equal(options.signal, abort);
    assert.equal(options.redirect, 'error'); assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Authorization, undefined);
    return response(200, { message: 'Internal account details', code: '123456' });
  });
  assert.equal(notice, RESET_REQUEST_NOTICE);
  const saved = JSON.stringify([...h.values.values()]);
  assert.doesNotMatch(saved, /person@example|123456|new-password/i);
  assert.equal(recoveryWaitSeconds((await h.client.getCooldowns()).requestCode, h.clock()), 60);
});

test('duplicate taps cannot issue two code requests, even before storage finishes', async () => {
  const h = setup(); let release, calls = 0;
  const started = new Promise(resolve => { release = resolve; });
  const send = async () => { calls++; await started; return response(); };
  const first = h.client.requestPasswordReset('person@example.com', signal(), send);
  await assert.rejects(h.client.requestPasswordReset('person@example.com', signal(), send), /already in progress/);
  release(); await first;
  assert.equal(calls, 1);
});

test('cooldown survives reopening or restarting and changing the email cannot bypass it', async () => {
  const h = setup(); let calls = 0;
  const send = async () => { calls++; return response(202); };
  await h.client.requestPasswordReset('first@example.com', signal(), send);
  const reopened = createPasswordRecoveryClient(h.storage, h.clock);
  await assert.rejects(reopened.requestPasswordReset('another@example.com', signal(), send), /wait 60 seconds/);
  h.advance(59_001);
  assert.equal(recoveryWaitSeconds((await reopened.getCooldowns()).requestCode, h.clock()), 1);
  h.advance(999);
  await reopened.requestPasswordReset('another@example.com', signal(), send);
  assert.equal(calls, 2);
});

test('timeouts and network failures retain the email cooldown and are never retried automatically', async () => {
  const h = setup(); let calls = 0;
  const send = async () => { calls++; throw new Error('private transport details'); };
  await assert.rejects(h.client.requestPasswordReset('person@example.com', signal(), send), /Check your email/);
  await assert.rejects(h.client.requestPasswordReset('person@example.com', signal(), send), /wait 60 seconds/);
  assert.equal(calls, 1);
});

test('request throttling honors Retry-After seconds, HTTP dates and safe defaults', async () => {
  for (const format of ['seconds', 'date', 'invalid']) {
    const h = setup();
    const value = format === 'seconds' ? '120' : format === 'date' ? new Date(h.clock() + 180_000).toUTCString() : 'invalid';
    const expected = format === 'seconds' ? 120_000 : format === 'date' ? 180_000 : 60_000;
    await assert.rejects(h.client.requestPasswordReset('person@example.com', signal(), async () => response(429, {}, value)), error => error.retryAt === h.clock() + expected);
    assert.equal((await h.client.getCooldowns()).requestCode, h.clock() + expected);
  }
});

test('invalid input and cancelled requests never reach the backend', async () => {
  const h = setup(), send = () => { throw new Error('Unexpected network call'); };
  await assert.rejects(h.client.requestPasswordReset('not-an-email', signal(), send), /email address/);
  for (const [email, code, password] of [['bad', '123456', 'abcdef'], ['a@example.com', '12345', 'abcdef'], ['a@example.com', 'abcdef', 'abcdef'], ['a@example.com', '123456', 'short']]) {
    await assert.rejects(h.client.resetPassword(email, code, password, signal(), send), /email address|six-digit|at least 6/);
  }
  const controller = new AbortController(); controller.abort();
  await assert.rejects(h.client.requestPasswordReset('a@example.com', controller.signal, send), /cancelled/);
  await assert.rejects(h.client.resetPassword('a@example.com', '123456', 'abcdef', controller.signal, send), /cancelled/);
  assert.equal(h.values.size, 0);
});

test('reset-password submits code and new password to the existing endpoint without making a local session', async () => {
  for (const status of [200, 204]) {
    const h = setup();
    const result = await h.client.resetPassword(' PERSON@EXAMPLE.COM ', '123456', 'new-password', signal(), async (url, options) => {
      assert.equal(url, API_URL + '/api/auth/reset-password');
      assert.deepEqual(JSON.parse(options.body), { email: 'person@example.com', code: '123456', newPassword: 'new-password' });
      assert.equal(options.redirect, 'error');
      return response(status);
    });
    assert.equal(result, undefined); assert.equal(h.values.size, 0);
  }
});

test('incorrect and expired codes are actionable; backend details are never echoed', async () => {
  for (const status of [400, 410]) {
    const h = setup();
    await assert.rejects(h.client.resetPassword('person@example.com', '123456', 'new-password', signal(), async () => response(status, { code: '123456', message: 'private@example.com' })), error => /incorrect or expired/.test(error.message) && !/123456|private@example/.test(error.message));
  }
  for (const status of [400, 404, 500]) {
    const h = setup();
    await assert.rejects(h.client.requestPasswordReset('person@example.com', signal(), async () => response(status, { message: 'Email does not exist' })), /couldn't request a reset code/);
  }
});

test('unconfirmed or explicitly failed resets never show password-updated success', async () => {
  for (const [status, body] of [[202, {}], [200, { success: false }], [200, { status: 'pending' }], [500, {}]]) {
    const h = setup();
    await assert.rejects(h.client.resetPassword('person@example.com', '123456', 'new-password', signal(), async () => response(status, body)), /wasn't confirmed/);
  }
});

test('reset throttling is persisted and does not reset the separate email timer', async () => {
  const h = setup();
  await h.client.requestPasswordReset('person@example.com', signal(), async () => response());
  await assert.rejects(h.client.resetPassword('person@example.com', '123456', 'new-password', signal(), async () => response(429, {}, '120')), /Too many attempts/);
  const reopened = createPasswordRecoveryClient(h.storage, h.clock);
  await assert.rejects(reopened.resetPassword('person@example.com', '123456', 'new-password', signal(), () => { throw new Error('Unexpected network call'); }), /wait 120 seconds/);
  assert.deepEqual(await reopened.getCooldowns(), { requestCode: h.clock() + 60_000, resetPassword: h.clock() + 120_000 });
});

test('a concurrent password reset and cancellation during body reading cannot report success', async () => {
  const h = setup(); let release;
  const wait = new Promise(resolve => { release = resolve; });
  const first = h.client.resetPassword('person@example.com', '123456', 'new-password', signal(), async () => { await wait; return response(); });
  await assert.rejects(h.client.resetPassword('person@example.com', '123456', 'new-password', signal()), /already in progress/);
  release(); await first;
  const controller = new AbortController();
  await assert.rejects(h.client.resetPassword('person@example.com', '123456', 'new-password', controller.signal, async () => ({ ...response(), json: async () => { controller.abort(); return {}; } })), /cancelled/);
});

test('storage failures cannot dispatch an email without its retry guard', async () => {
  const storage = { getItem: async () => null, setItem: async () => { throw new Error('Disk unavailable'); } };
  const client = createPasswordRecoveryClient(storage);
  let calls = 0;
  await assert.rejects(client.requestPasswordReset('person@example.com', signal(), async () => { calls++; return response(); }), /retry timer/);
  assert.equal(calls, 0);
});
