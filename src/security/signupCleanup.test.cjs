const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { values, secureValues } = require("../testStorage.cjs");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { clearPendingSignupForEmail } = require("./signup.ts");

test("removes pending signup data only from stores matching the deleted email", async () => {
  const key = "ts_pending_signup_secure_v1";
  secureValues.set(key, JSON.stringify({ email: "other@example.test", password: "secure" }));
  values.set("ts_pending_signup", JSON.stringify({ email: "deleted@example.test", password: "legacy" }));
  assert.equal(await clearPendingSignupForEmail("deleted@example.test"), true);
  assert.equal(secureValues.has(key), true);
  assert.equal(values.has("ts_pending_signup"), false);
});
