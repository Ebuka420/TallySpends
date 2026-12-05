const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  filename,
);
const { loginSession, registerSession } = require('./register.ts');
const { API_URL } = require('./api.ts');
const signup = { fullName: 'Test User', email: 'test@example.com', password: 'test-password', tallyTag: 'testuser', phoneNumber: '00000000000' };

test('login sends credentials to the backend and returns only a valid session', async () => {
  let calls = 0;
  const session = await loginSession(signup.email, signup.password, async (url, options) => {
    calls++;
    assert.equal(url, `${API_URL}/api/auth/login`);
    assert.deepEqual(JSON.parse(options.body), { emailOrTallyTag: signup.email, password: signup.password });
    return { ok: true, status: 200, json: async () => ({ accessToken: 'access', refreshToken: 'refresh', userId: 1 }) };
  });
  assert.equal(calls, 1);
  assert.deepEqual(session, { accessToken: 'access', refreshToken: 'refresh', userId: 1 });
});

test('invalid login credentials fail immediately without a local-account fallback', async () => {
  let calls = 0;
  await assert.rejects(loginSession(signup.email, 'wrong-password', async () => {
    calls++;
    return { ok: false, status: 401, json: async () => ({ message: 'Invalid credentials' }) };
  }), /Invalid credentials/);
  assert.equal(calls, 1);
});

test('registration establishes a backend session before onboarding', async () => {
  let calls = 0;
  const session = await registerSession(signup, async (url, options) => {
    calls++;
    assert.equal(url, `${API_URL}/api/auth/register`);
    assert.deepEqual(JSON.parse(options.body), signup);
    return { ok: true, status: 200, json: async () => ({ accessToken: 'access', refreshToken: 'refresh', userId: 1 }) };
  });
  assert.equal(calls, 1);
  assert.deepEqual(session, { accessToken: 'access', refreshToken: 'refresh', userId: 1 });
});

test('registration without returned tokens logs in only after successful registration', async () => {
  const calls = [];
  const session = await registerSession(signup, async (url, options) => {
    calls.push(url);
    if (url.endsWith('/register')) return { ok: true, status: 200, json: async () => ({}) };
    assert.deepEqual(JSON.parse(options.body), { emailOrTallyTag: signup.email, password: signup.password });
    return { ok: true, status: 200, json: async () => ({ accessToken: 'access' }) };
  });
  assert.deepEqual(calls, [`${API_URL}/api/auth/register`, `${API_URL}/api/auth/login`]);
  assert.equal(session.accessToken, 'access');
});

test('duplicate registration does not attempt login or report success', async () => {
  let calls = 0;
  await assert.rejects(registerSession(signup, async () => {
    calls++;
    return { ok: false, status: 409, json: async () => ({ message: 'Duplicate email' }) };
  }), /already exists/);
  assert.equal(calls, 1);
});

test('registration displays backend field requirements without exposing submitted values', async () => {
  await assert.rejects(registerSession(signup, async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      title: 'One or more validation errors occurred.',
      errors: { Email: ['Invalid email'], PhoneNumber: ['Invalid phone'] },
    }),
  })), /Please correct: email: Invalid email; phone number: Invalid phone/);
});

test('registration network failures never proceed to login', async () => {
  const calls = [];
  await assert.rejects(registerSession(signup, async url => {
    calls.push(url);
    throw new TypeError('Network request failed');
  }), /Check your connection and try again/);
  assert.deepEqual(calls, [`${API_URL}/api/auth/register`]);
});
