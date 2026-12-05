const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
const { fetchPlanning } = require('../src/budget/backend.ts');

const API_ORIGIN = "https://tallyspendapi-staging.up.railway.app";
const CONFIG_PATH = path.resolve(__dirname, "..", ".env.staging.test.local");
const EXPECTED_KEYS = [
  "STAGING_TEST_EMAIL_1",
  "STAGING_TEST_PASSWORD_1",
  "STAGING_TEST_EMAIL_2",
  "STAGING_TEST_PASSWORD_2",
];
const MAX_RESPONSE_BYTES = 2_000_000;

function readAccounts() {
  let contents;
  try {
    contents = fs.readFileSync(CONFIG_PATH, "utf8");
  } catch {
    throw new Error("Secure local staging configuration is unavailable.");
  }

  const values = new Map();
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine;
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) throw new Error("Secure local staging configuration has an invalid format.");
    const key = line.slice(0, separator).trim();
    if (!EXPECTED_KEYS.includes(key) || values.has(key)) {
      throw new Error("Secure local staging configuration has unexpected or duplicate fields.");
    }
    values.set(key, line.slice(separator + 1));
  }

  if (EXPECTED_KEYS.some(key => !values.has(key))) {
    throw new Error("Secure local staging configuration is incomplete.");
  }

  const accounts = [1, 2].map(index => ({
    email: values.get(`STAGING_TEST_EMAIL_${index}`).trim(),
    password: values.get(`STAGING_TEST_PASSWORD_${index}`),
  }));
  if (accounts.some(account => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.email))) {
    throw new Error("Secure local staging configuration has an invalid account identifier.");
  }
  if (accounts.some(account => !account.password.length)) {
    throw new Error("Enter both passwords in the local config file before running tests.");
  }
  return accounts;
}

const results = [];
function record(name, passed, status, note = "") {
  results.push(passed);
  const state = passed ? "PASS" : "FAIL";
  const http = Number.isInteger(status) ? ` HTTP ${status}` : "";
  const suffix = note ? ` (${note})` : "";
  process.stdout.write(`${name}: ${state}${http}${suffix}\n`);
}

async function request(pathname, { token, method = "GET", body } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(`${API_ORIGIN}${pathname}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { status: null, data: null, note: "network error or timeout" };
  }
  if (response.status >= 300 && response.status < 400) {
    return { status: response.status, data: null, note: "redirect not followed" };
  }

  let text;
  try {
    text = await response.text();
  } catch {
    return { status: response.status, data: null, note: "unreadable response" };
  }
  if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
    return { status: response.status, data: null, note: "response exceeded safety limit" };
  }
  if (!text.trim()) return { status: response.status, data: null };
  try {
    return { status: response.status, data: JSON.parse(text) };
  } catch {
    return { status: response.status, data: null, note: "non-JSON response" };
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function responseEmailMatches(value, email) {
  return isObject(value)
    && typeof value.email === "string"
    && value.email.trim().toLowerCase() === email.toLowerCase();
}

function isBalance(value) {
  return isObject(value)
    && Number.isSafeInteger(value.balanceKobo)
    && value.currency === "NGN"
    && typeof value.balance === "number"
    && Number.isFinite(value.balance)
    && Math.round(value.balance * 100) === value.balanceKobo;
}

function isLedger(value) {
  if (!Array.isArray(value)) return false;
  const ids = new Set();
  return value.every(item => {
    if (!isObject(item)
      || !Number.isSafeInteger(item.id)
      || item.id <= 0
      || ids.has(String(item.id))
      || !["Credit", "Debit"].includes(item.entryType)
      || !["Pending", "Posted", "Reversed"].includes(item.status)
      || typeof item.amount !== "number"
      || !Number.isFinite(item.amount)
      || item.entryType === "Credit" && item.amount < 0
      || item.entryType === "Debit" && item.amount > 0
      || typeof item.source !== "string"
      || typeof item.createdAt !== "string"
      || !Number.isFinite(Date.parse(item.createdAt))
      || item.description !== null && typeof item.description !== "string") return false;
    ids.add(String(item.id));
    return true;
  });
}

function isWalletAccount(value) {
  return isObject(value)
    && typeof value.accountNumber === "string"
    && /^\d{10}$/.test(value.accountNumber)
    && typeof value.accountName === "string"
    && Boolean(value.accountName.trim())
    && typeof value.bankName === "string"
    && Boolean(value.bankName.trim())
    && typeof value.status === "string"
    && Boolean(value.status.trim());
}

function isKycStatus(value) {
  const nextStep = isObject(value)
    ? String(value.nextStep || value.next_step || "").trim().toLowerCase()
    : "";
  return ["verify_email", "verify_identity", "under_review", "submit_details", "opening_account", "done"].includes(nextStep);
}

function isTransactionFeed(value) {
  if (!Array.isArray(value)) return false;
  const ids = new Set();
  return value.every(item => {
    const id = isObject(item) ? String(item.id ?? "").trim() : "";
    if (!id || ids.has(id)
      || typeof item.amount !== "number"
      || !Number.isFinite(item.amount)
      || item.amount < 0
      || typeof item.currency !== "string"
      || item.currency.trim().toUpperCase() !== "NGN"
      || !["Income", "Expense"].includes(item.transactionType)
      || typeof item.source !== "string"
      || !item.source.trim()
      || typeof item.isRecurring !== "boolean"
      || typeof item.transactionDate !== "string"
      || !/(?:Z|\+00:00)$/i.test(item.transactionDate)
      || !Number.isFinite(Date.parse(item.transactionDate))) return false;
    ids.add(id);
    return true;
  });
}

async function testAccount(account, index) {
  const prefix = `account-${index}`;
  const login = await request("/api/auth/login", {
    method: "POST",
    body: { emailOrTallyTag: account.email, password: account.password },
  });
  const authData = login.data;
  const accessToken = isObject(authData)
    ? (typeof authData.accessToken === "string" ? authData.accessToken : authData.token)
    : null;
  const refreshToken = isObject(authData) ? authData.refreshToken : null;
  const validLogin = login.status === 200
    && typeof accessToken === "string" && Boolean(accessToken.trim())
    && typeof refreshToken === "string" && Boolean(refreshToken.trim());
  record(`${prefix} login`, validLogin, login.status, login.note || (!validLogin && login.status === 200 ? "invalid auth response shape" : ""));
  if (!validLogin) return null;

  const refresh = await request("/api/auth/refresh", {
    method: "POST",
    body: { refreshToken },
  });
  const refreshedAccessToken = isObject(refresh.data)
    ? (typeof refresh.data.accessToken === "string" ? refresh.data.accessToken : refresh.data.token)
    : null;
  const refreshedToken = isObject(refresh.data) ? refresh.data.refreshToken : null;
  const validRefresh = refresh.status === 200
    && typeof refreshedAccessToken === "string" && Boolean(refreshedAccessToken.trim())
    && typeof refreshedToken === "string" && Boolean(refreshedToken.trim());
  record(`${prefix} session refresh`, validRefresh, refresh.status, refresh.note || (!validRefresh && refresh.status === 200 ? "invalid refresh response shape" : ""));
  if (!validRefresh) return null;

  const profile = await request("/api/users/me", { token: refreshedAccessToken });
  const profileMatches = profile.status === 200 && responseEmailMatches(profile.data, account.email);
  record(`${prefix} profile identity`, profileMatches, profile.status,
    profile.note || (!profileMatches && profile.status === 200 ? "profile identity did not match configured account" : ""));

  const balance = await request("/api/wallet/balance", { token: refreshedAccessToken });
  record(`${prefix} wallet balance`, balance.status === 200 && isBalance(balance.data), balance.status,
    balance.note || (balance.status === 200 && !isBalance(balance.data) ? "invalid balance response shape" : ""));

  const ledger = await request("/api/wallet/ledger?limit=50", { token: refreshedAccessToken });
  record(`${prefix} wallet ledger`, ledger.status === 200 && isLedger(ledger.data), ledger.status,
    ledger.note || (ledger.status === 200 && !isLedger(ledger.data) ? "invalid ledger response shape" : ""));

  const walletAccount = await request("/api/wallet/account", { token: refreshedAccessToken });
  const walletAccountValid = walletAccount.status === 200 && isWalletAccount(walletAccount.data);
  record(`${prefix} wallet account`, walletAccountValid, walletAccount.status,
    walletAccount.note || (walletAccount.status === 200 && !walletAccountValid ? "invalid wallet account response shape" : ""));

  const kyc = await request("/api/wallet/kyc", { token: refreshedAccessToken });
  const kycValid = kyc.status === 200 && isKycStatus(kyc.data);
  record(`${prefix} KYC status read`, kycValid, kyc.status,
    kyc.note || (kyc.status === 200 && !kycValid ? "invalid KYC status response shape" : ""));

  const transactions = await request("/api/transactions", { token: refreshedAccessToken });
  const transactionsValid = transactions.status === 200 && isTransactionFeed(transactions.data);
  record(`${prefix} transaction history`, transactionsValid, transactions.status,
    transactions.note || (transactions.status === 200 && !transactionsValid ? "invalid transaction response shape" : ""));

  const planning = await fetchPlanning(async pathname => {
    const result = await request(pathname, { token: refreshedAccessToken });
    record(`${prefix} planning read ${pathname.replace(/\/\d+/g, '/:id')}`, result.status === 200 || pathname === '/api/budgets/current/status' && result.status === 404, result.status);
    return { status: result.status || 0, data: result.data };
  }, 'integration-account-' + index, 'synthetic');
  for (const feature of ['budget', 'savings', 'ajo', 'balance']) {
    record(`${prefix} planning ${feature} decoder`, !planning.planningErrors?.[feature], null, planning.planningErrors?.[feature] ? 'contract or service response needs review' : '');
  }
  const loginEmailMatches = responseEmailMatches(authData, account.email);
  const userId = isObject(authData)
    ? (authData.userId ?? authData.id ?? profile.data?.userId ?? profile.data?.id)
    : undefined;
  return {
    emailMatches: profileMatches && loginEmailMatches,
    userId: userId === undefined || userId === null ? null : String(userId),
    walletAccountNumber: walletAccountValid ? walletAccount.data.accountNumber : null,
    token: refreshedAccessToken,
    transactions: transactionsValid ? transactions.data : null,
  };
}

async function testTransactionIsolation(first, second) {
  if (!first?.token || !second?.token) {
    record("cross-account transaction isolation", false, null, "both authenticated sessions are required");
    return;
  }
  const probes = [];
  if (first.transactions?.length) probes.push({ owner: first, reader: second, label: "account-1 transaction" });
  if (second.transactions?.length) probes.push({ owner: second, reader: first, label: "account-2 transaction" });
  if (!probes.length) {
    record("cross-account transaction isolation", false, null, "neither account has a transaction to probe");
    return;
  }
  for (const probe of probes) {
    const transactionId = probe.owner.transactions[0].id;
    const crossRead = await request(`/api/transactions/${encodeURIComponent(String(transactionId))}`, {
      token: probe.reader.token,
    });
    const denied = crossRead.status === 403 || crossRead.status === 404;
    record(`cross-read isolation (${probe.label})`, denied, crossRead.status,
      crossRead.note || (!denied ? "another account could read this transaction or the service returned an unexpected status" : ""));
  }
}

async function main() {
  let accounts;
  try {
    accounts = readAccounts();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
    return;
  }

  const first = await testAccount(accounts[0], 1);
  const second = await testAccount(accounts[1], 2);
  const identitiesAreDistinct = Boolean(first?.emailMatches && second?.emailMatches
    && first.userId && second.userId && first.userId !== second.userId);
  record("account identity isolation", identitiesAreDistinct, null,
    !identitiesAreDistinct ? "verified profile emails and distinct user IDs are required" : "");
  const walletAccountsAreDistinct = Boolean(first?.walletAccountNumber && second?.walletAccountNumber
    && first.walletAccountNumber !== second.walletAccountNumber);
  record("wallet account isolation", walletAccountsAreDistinct, null,
    !walletAccountsAreDistinct ? "both account numbers must be present and distinct" : "");
  await testTransactionIsolation(first, second);

  process.stdout.write("OCR: SKIPPED (physical-device synthetic receipt acceptance pending; backend-reported contract documented)\n");
  const failed = results.filter(passed => !passed).length;
  process.stdout.write(`Summary: ${results.length - failed} passed, ${failed} failed\n`);
  if (failed) process.exitCode = 1;
}

main().catch(() => {
  process.stderr.write("Integration runner stopped unexpectedly; sensitive response data was not logged.\n");
  process.exitCode = 1;
});
