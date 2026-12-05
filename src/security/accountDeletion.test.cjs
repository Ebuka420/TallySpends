const { test } = require("node:test");
const assert = require("node:assert/strict");
require("../testStorage.cjs");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { deleteAccount, AccountDeletionError } = require("./accountDeletion.ts");

test("delete account uses the confirmed Swagger route with password reauthentication", async () => {
  await deleteAccount("  secret-password  ", async (path, init) => {
    assert.equal(path, "/api/users/me/delete");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), { password: "secret-password" });
    return { status: 200, data: { success: true } };
  });
});

test("delete account rejects missing passwords and ambiguous HTTP outcomes", async () => {
  await assert.rejects(deleteAccount("", async () => ({ status: 200, data: null })), AccountDeletionError);
  await assert.rejects(deleteAccount("password", async () => ({ status: 202, data: null })), /not confirmed/);
  await assert.rejects(deleteAccount("password", async () => ({ status: 400, data: null })), /password or deletion confirmation/i);
  await assert.rejects(deleteAccount("password", async () => ({ status: 409, data: null })), /unresolved account or financial obligation/i);
  await assert.rejects(deleteAccount("password", async () => ({ status: 429, data: null })), /Too many/);
  await assert.rejects(deleteAccount("password", async () => ({ status: 200, data: { success: false } })), /not confirmed/);
});
