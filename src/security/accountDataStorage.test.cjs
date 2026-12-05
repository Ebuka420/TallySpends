const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { values } = require("../testStorage.cjs");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { clearOwnedAccountStorage } = require("./accountDataStorage.ts");

test("clears the deleted account's local records and preserves another account and device preferences", async () => {
  const owner = "id:cleanup-alpha", email = "alpha@example.test";
  const targetKeys = [
    `ts_account_profile_v1_${encodeURIComponent(owner)}`,
    `ts_planning_wallet_v2_${encodeURIComponent(owner)}`,
    `ts_plan_schedules_v1_${encodeURIComponent(owner)}`,
    `ts_bucket_drafts_v1_${encodeURIComponent(owner)}`,
    `ts_notifications_v2_${encodeURIComponent(owner)}`,
    `ts_coach_history_v1_${encodeURIComponent(owner)}_bank%3Aaccount-1`,
    `ts_custom_categories_${encodeURIComponent(owner)}`,
    `ts_cards_v2_${encodeURIComponent(owner)}`,
  ];
  targetKeys.forEach(key => values.set(key, "private"));
  values.set(`ts_account_profile_v1_${encodeURIComponent("id:other")}`, "other-profile");
  values.set("ts_theme", "aurora");
  values.set("ts_tab_bar_opacity", "0.72");
  values.set("ts_user", JSON.stringify({ userId: "cleanup-alpha", email }));
  values.set("ts_registered_users", JSON.stringify([
    { email, tallyTag: "alpha" },
    { email: "other@example.test", tallyTag: "other" },
  ]));

  await clearOwnedAccountStorage(owner, email, "alpha");

  for (const key of targetKeys) assert.equal(values.has(key), false, key);
  assert.equal(values.has(`ts_account_profile_v1_${encodeURIComponent("id:other")}`), true);
  assert.equal(values.get("ts_theme"), "aurora");
  assert.equal(values.get("ts_tab_bar_opacity"), "0.72");
  assert.equal(values.has("ts_user"), false);
  assert.deepEqual(JSON.parse(values.get("ts_registered_users")), [{ email: "other@example.test", tallyTag: "other" }]);
});

test("does not remove the persisted active profile for a different account", async () => {
  const other = { userId: "cleanup-beta", email: "beta@example.test" };
  values.set("ts_user", JSON.stringify(other));
  await clearOwnedAccountStorage("id:cleanup-alpha", "alpha@example.test", "alpha");
  assert.deepEqual(JSON.parse(values.get("ts_user")), other);
});
