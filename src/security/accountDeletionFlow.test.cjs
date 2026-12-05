const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { runConfirmedAccountDeletion, ConfirmedAccountDeletionCleanupError } = require("./accountDeletionFlow.ts");
const { assertAccountDataWritable, drainAccountDataWrites, persistAccountData } = require("./accountDataGuard.ts");
const { accountOwnedStorageKeys } = require("./accountDataCleanupKeys.ts");

test("rejected deletion confirmation leaves local session data writable and does not clean it", async () => {
  let cleaned = false;
  const failure = new Error("request rejected");
  await assert.rejects(runConfirmedAccountDeletion("id:rejected", async () => { throw failure; }, async () => { cleaned = true; }), failure);
  assert.equal(cleaned, false);
  assert.doesNotThrow(() => assertAccountDataWritable("id:rejected"));
});

test("confirmed deletion drains in-flight writes before cleanup and blocks later writes", async () => {
  let finishWrite;
  let cleanupFinished = false;
  const write = persistAccountData("id:confirmed", () => new Promise(resolve => { finishWrite = resolve; }));
  await new Promise(resolve => setImmediate(resolve));
  const deletion = runConfirmedAccountDeletion("id:confirmed", async () => {}, async () => {
    await drainAccountDataWrites("id:confirmed");
    cleanupFinished = true;
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(cleanupFinished, false);
  finishWrite();
  await Promise.all([write, deletion]);
  assert.equal(cleanupFinished, true);
  assert.throws(() => assertAccountDataWritable("id:confirmed"), /deleted/);
  assert.throws(() => persistAccountData("id:confirmed", async () => {}), /deleted/);
});

test("confirmed deletion stays fenced when local cleanup fails", async () => {
  await assert.rejects(runConfirmedAccountDeletion("id:cleanup-failure", async () => {}, async () => {
    throw new Error("storage unavailable");
  }), ConfirmedAccountDeletionCleanupError);
  assert.throws(() => assertAccountDataWritable("id:cleanup-failure"), /deleted/);
});

test("cleanup selects only the deleted owner's caches and preserves device-wide and neighboring data", () => {
  const owner = "id:alpha";
  const keys = [
    "ts_account_profile_v1_id%3Aalpha",
    "ts_account_profile_v1_id%3Abeta",
    "ts_coach_history_v1_id%3Aalpha_bank%3Abank-1",
    "ts_coach_history_v1_id%3Abeta_bank%3Abank-1",
    "ts_theme",
    "ts_tab_bar_opacity",
    "ts_sms_import_owner_v2",
    "ts_registered_users",
  ];
  assert.deepEqual(accountOwnedStorageKeys(keys, owner), [
    "ts_account_profile_v1_id%3Aalpha",
    "ts_coach_history_v1_id%3Aalpha_bank%3Abank-1",
  ]);
});
