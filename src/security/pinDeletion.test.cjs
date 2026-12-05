const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const crypto = require("node:crypto");
const ts = require("typescript");
const { secureValues } = require("../testStorage.cjs");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const previousLoad = require("node:module")._load;
require("node:module")._load = function(name, ...args) {
  if (name === "expo-crypto") return {
    CryptoDigestAlgorithm: { SHA256: "SHA-256" },
    digestStringAsync: async (_algorithm, value) => crypto.createHash("sha256").update(value).digest("hex"),
    getRandomBytesAsync: async size => new Uint8Array(size),
  };
  return previousLoad.call(this, name, ...args);
};
const { createPin, deletePinForOwner, readPin } = require("./pin.ts");
const { runConfirmedAccountDeletion } = require("./accountDeletionFlow.ts");

test("confirmed deletion drains PIN writes and removes PIN and biometric credentials", async () => {
  const owner = "id:pin-cleanup";
  await createPin(owner, "123456");
  assert.equal(secureValues.size, 1);
  await runConfirmedAccountDeletion(owner, async () => {}, () => deletePinForOwner(owner));
  assert.equal(secureValues.size, 0);
  await assert.rejects(readPin(owner), /deleted/);
});
