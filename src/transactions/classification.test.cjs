const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { classifyTransaction, normalizePaymentMethod, normalizeSpendingCategory } = require("./classification.ts");
const { reconcileInternalRecipient, sortRecipientCandidates, quickSortCategories } = require("../finance/intelligence.ts");

test("payment method and spending category remain separate classifications", () => {
  const result = classifyTransaction({
    source: "Manual",
    paymentMethodName: "card",
    categoryName: "Others",
  });
  assert.deepEqual(result, { source: "Manual", paymentMethod: "Card", spendingCategory: "Other" });
  assert.equal(normalizePaymentMethod("Bank transfer"), null);
  assert.equal(normalizeSpendingCategory("Food & dining"), "Food & Dining");
});
test("recipient and Quick Sort foundations use no fabricated financial records", () => {
  const candidates = [
    { accountNumber: "1234567890", bankCode: "999", source: "Bank", lastUsedAt: "2026-10-01T00:00:00Z" },
    { accountNumber: "9876543210", source: "Wallet", displayName: "Synthetic" },
  ];
  assert.equal(reconcileInternalRecipient("1234567890", candidates).confidence, "exact");
  assert.equal(reconcileInternalRecipient("0000000000", candidates), null);
  assert.equal(sortRecipientCandidates(candidates)[0].accountNumber, "1234567890");
  assert.deepEqual(quickSortCategories([{ category: "Transport" }, { category: "Food" }]).map(row => row.category), ["Food", "Transport"]);
});
