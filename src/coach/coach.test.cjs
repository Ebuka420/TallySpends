const { test } = require("node:test");
const assert = require("node:assert/strict");
require("../testStorage.cjs");
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
const { actionOffset, coachRestingTop, hoveredAction, COACH_BUTTON } = require("./menu.ts");
const { requestCoachReply } = require("./chat.ts");
const { coachFinancialFacts } = require("./history.ts");
const { API_URL } = require("../api.ts");
require('node:test').beforeEach(() => require('../session.ts').beginSession());

test("fan selection follows the displayed buttons at all four screen edges", () => {
  for (const right of [true, false]) for (const down of [true, false]) {
    for (let index = 0; index < 4; index++) {
      const point = actionOffset(index, right, down);
      assert.equal(hoveredAction(point.x, point.y, right, down), index);
      assert.equal(hoveredAction(point.x + 9, point.y - 9, right, down), index);
    }
  }
});
test("returning to the anchor or dragging away cancels selection", () => {
  for (const right of [true, false]) for (const down of [true, false]) {
    for (const [x, y] of [[0, 0], [15, 15], [500, 500], [-500, -500]]) assert.equal(hoveredAction(x, y, right, down), -1);
  }
});
test("the fan stays inside a small portrait screen when docked at either edge", () => {
  const width = 320, height = 568;
  for (const right of [true, false]) for (const down of [true, false]) {
    const anchorX = right ? width - COACH_BUTTON - 20 : 20;
    const anchorY = down ? 70 : height - COACH_BUTTON - 110;
    for (let index = 0; index < 4; index++) {
      const point = actionOffset(index, right, down);
      const centerX = anchorX + COACH_BUTTON / 2 + point.x;
      const centerY = anchorY + COACH_BUTTON / 2 + point.y;
      assert.ok(centerX - 31 > 0 && centerX + 31 < width);
      assert.ok(centerY - 31 > 20 && centerY + 31 < height - 20);
    }
  }
});
test("the coach anchor rests above navigation with stable clearance across safe-area insets", () => {
  for (const [height, bottomInset] of [[844, 34], [800, 24], [720, 0]]) {
    const minY = 26;
    const top = coachRestingTop(height, COACH_BUTTON, bottomInset, minY);
    assert.equal(height - top - COACH_BUTTON, bottomInset + 72);
    assert.ok(top >= minY);
  }
});
test("all-account coach context distinguishes budgets from manually recorded activity", () => {
  const facts = coachFinancialFacts("A", {
    version: 1,
    userId: "A",
    openingBalance: 125000,
    backend: { budgetId: 9, period: "2026-11", totalAmount: 500000, totalSpent: 125000, remaining: 375000 },
    budgets: [{ id: "budget-9-category-1", userId: "A", name: "Food", category: "Food & Dining", allocatedAmount: 200000, spentAmount: 50000, remainingAmount: 150000, period: "custom", startDate: "2026-11-01", status: "active", createdAt: "", updatedAt: "" }],
    savings: [{ id: "1", name: "Emergency", kind: "personal", ownerTag: "@a", target: 100000, saved: 25000, unlockDate: "", status: "active", participants: [], activity: [], createdAt: "", updatedAt: "" }],
    transactions: [],
    activity: [],
    operations: [],
    deductions: {},
    review: {},
  }, [
    { id: "1", title: "Salary", amount: 1000, category: "Other", type: "income", source: "Manual", date: "2026-11-28T00:00:00Z" },
    { id: "2", title: "Food", amount: 250, category: "Food & Dining", type: "expense", source: "Manual", date: "2026-11-28T00:00:00Z" },
  ]);
  assert.ok(facts.some(fact => fact.text.includes("selected financial context is All Accounts")));
  assert.ok(facts.every(fact => !fact.text.includes("Wallet balance")));
  assert.ok(facts.some(fact => fact.text.includes("2026-11 budget")));
  assert.ok(facts.some(fact => fact.text.includes("income NGN 1,000.00, expenses NGN 250.00")));
});
test("coach financial context is unavailable rather than fabricated", () => {
  const facts = coachFinancialFacts("A", null, [], "Couldn't load transactions");
  assert.ok(facts.some(fact => fact.text.includes("Financial account data is unavailable")));
  assert.ok(facts.some(fact => fact.text.includes("do not estimate")));
});
test("linked-bank and wallet Coach context never borrows all-account transactions", () => {
  const { bankAccountScope, WALLET_ACCOUNT } = require("../financialAccountContext.ts");
  const wallet = {
    version: 1, userId: "A", openingBalance: 125000,
    backend: { budgetId: 9, period: "2026-11", totalAmount: 500000, totalSpent: 125000, remaining: 375000 },
    budgets: [], savings: [], transactions: [], activity: [], operations: [], deductions: {}, review: {},
  };
  const transactions = [{ id: "1", title: "Mixed source", amount: 100, category: "Other", type: "expense", source: "BankSync", date: "2026-11-28T00:00:00Z" }];
  const bank = coachFinancialFacts("A", wallet, transactions, null, bankAccountScope("101"));
  assert.equal(bank.length, 2);
  assert.ok(bank.every(fact => !fact.text.includes("NGN 1,250.00") && !fact.text.includes("500,000")));
  const walletFacts = coachFinancialFacts("A", wallet, transactions, null, WALLET_ACCOUNT);
  assert.equal(walletFacts.length, 2);
  assert.ok(walletFacts.some(fact => fact.text.includes("NGN 1,250.00")));
  assert.ok(walletFacts.every(fact => !fact.text.includes("Mixed source")));
});
test("chat keeps the existing API contract and returns only a valid reply", async () => {
  const signal = new AbortController().signal;
  const reply = await requestCoachReply("Help with a budget", "test-token", signal, async (url, options) => {
    assert.equal(url, `${API_URL}/api/chat`);
    assert.deepEqual(JSON.parse(options.body), { message: "Help with a budget" });
    assert.equal(options.headers.Authorization, "Bearer test-token");
    assert.equal(options.signal, signal);
    return { ok: true, json: async () => ({ assistantMessage: { content: " A useful reply " } }) };
  });
  assert.equal(reply, "A useful reply");
});
test("missing authentication, server failures and empty replies stay retryable errors", async () => {
  const signal = new AbortController().signal;
  await assert.rejects(requestCoachReply("Question", null, signal, () => { throw Error("Must not call the API"); }), /Sign in again/);
  await assert.rejects(requestCoachReply("Question", null, signal), error => error.requiresSignIn === true);
  await assert.rejects(requestCoachReply("Question", "test", signal, async () => ({ ok: false, status: 401 })), /session has expired/);
  assert.equal(require("../session.ts").sessionHasExpired(), true);
  await require("../session.ts").beginSession();
  await assert.rejects(requestCoachReply("Question", "test", signal, async () => ({ ok: false, status: 500 })), /couldn't connect/);
  await assert.rejects(requestCoachReply("Question", "test", signal, async () => ({ ok: true, json: async () => { throw new SyntaxError("Invalid response"); } })), /couldn't finish/);
  for (const data of [null, {}, { assistantMessage: { content: " " } }, { assistantMessage: { content: {} } }]) {
    await assert.rejects(requestCoachReply("Question", "test", signal, async () => ({ ok: true, json: async () => data })), /couldn't finish/);
  }
});

test("an expired access token is refreshed, persisted and retried once", async () => {
  const signal = new AbortController().signal;
  const calls = [];
  let saved;
  const reply = await requestCoachReply("Question", "expired", signal, async (url, options) => {
    calls.push(url);
    if (url.endsWith("/auth/refresh")) {
      assert.deepEqual(JSON.parse(options.body), { refreshToken: "refresh" });
      return { ok: true, status: 200, json: async () => ({ accessToken: "renewed", refreshToken: "rotated" }) };
    }
    assert.equal(options.signal, signal);
    if (calls.length === 1) return { ok: false, status: 401 };
    assert.deepEqual(saved, ["renewed", "rotated"]);
    assert.equal(options.headers.Authorization, "Bearer renewed");
    return { ok: true, json: async () => ({ assistantMessage: { content: "Reply" } }) };
  }, { refreshToken: "refresh", saveTokens: async (...tokens) => { saved = tokens; } });
  assert.equal(reply, "Reply");
  assert.deepEqual(calls, [`${API_URL}/api/chat`, `${API_URL}/api/auth/refresh`, `${API_URL}/api/chat`]);
});

test("a missing access token can recover using the saved refresh token", async () => {
  let saved;
  const reply = await requestCoachReply("Question", null, new AbortController().signal, async (url, options) => {
    if (url.endsWith("/auth/refresh")) return { ok: true, status: 200, json: async () => ({ token: "renewed", refreshToken: "rotated" }) };
    assert.equal(options.headers.Authorization, "Bearer renewed");
    return { ok: true, json: async () => ({ assistantMessage: { content: "Reply" } }) };
  }, { refreshToken: "refresh", saveTokens: async (...tokens) => { saved = tokens; } });
  assert.equal(reply, "Reply");
  assert.deepEqual(saved, ["renewed", "rotated"]);
});

test("rejected sessions stop after one refresh attempt", async () => {
  for (const token of [null, "expired"]) {
    await require('../session.ts').beginSession();
    let refreshes = 0;
    await assert.rejects(requestCoachReply("Question", token, new AbortController().signal, async (url) => {
      if (url.endsWith("/auth/refresh")) {
        refreshes++;
        return { ok: true, status: 200, json: async () => ({ accessToken: "still-rejected", refreshToken: "rotated" }) };
      }
      return { ok: false, status: 401 };
    }, { refreshToken: "refresh", saveTokens: async () => {} }), /session has expired/);
    assert.equal(refreshes, 1);
  }
});
