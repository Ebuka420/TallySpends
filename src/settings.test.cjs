const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const ts = require("typescript");
const original = Module._load;
let stored = JSON.stringify({ showSavings: false, privateMode: "invalid" });
let rejectWrite = false;
Module._load = function(name, ...args) {
  if (name === "react") return { useEffect: fn => fn(), useSyncExternalStore: (_, get) => get() };
  if (name === "@react-native-async-storage/async-storage") return { getItem: async () => stored, setItem: async (_, value) => {
    await new Promise(resolve => setTimeout(resolve, 5));
    if (rejectWrite) throw new Error("Device storage unavailable");
    stored = value;
  } };
  return original.call(this, name, ...args);
};
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { usePreferences, savePreferences } = require("./settings.ts");
(async () => {
  await Promise.all([savePreferences({ showInsights: false }), savePreferences({ privateMode: true })]);
  assert.equal(usePreferences().values.showSavings, false, "Stored visibility survives other changes");
  assert.equal(usePreferences().values.curvedTabBar, true, "Older saved preferences receive curved navigation by default");
  assert.equal(usePreferences().values.tabBarShade, 1, "Older saved preferences receive the charcoal navigation style");
  await savePreferences({ tabBarShade: 0.47 });
  assert.equal(JSON.parse(stored).tabBarShade, 0.47, "Intermediate grey shades persist precisely");
  await savePreferences({ curvedTabBar: false });
  assert.equal(JSON.parse(stored).curvedTabBar, false, "Rectangular navigation persists alongside existing preferences");
  assert.equal(usePreferences().values.showInsights, false, "Concurrent writes preserve the first update");
  assert.equal(usePreferences().values.privateMode, true, "Concurrent writes preserve the second update");
  rejectWrite = true;
  await assert.rejects(savePreferences({ privateMode: false }));
  assert.equal(usePreferences().values.privateMode, true, "A failed save cannot report new settings as committed");
  await assert.rejects(savePreferences({ curvedTabBar: true }));
  assert.equal(usePreferences().values.curvedTabBar, false, "A failed save preserves the selected navigation shape");
  await assert.rejects(savePreferences({ tabBarShade: 1 }));
  assert.equal(usePreferences().values.tabBarShade, 0.47, "A failed save preserves the selected navigation colour");
  rejectWrite = false;
  await savePreferences({ showBudgets: false });
  await savePreferences({ tabBarShade: 1 });
  assert.equal(JSON.parse(stored).tabBarShade, 1, "The dark option can be saved after a failed attempt");
  assert.equal(usePreferences().values.showBudgets, false, "A failed write does not block later saves");
  await assert.rejects(savePreferences({ tabBarShade: NaN }));
  assert.equal(usePreferences().values.tabBarShade, 1, "Invalid slider values cannot overwrite the saved colour");
  for (const [saved, expected] of [
    [{ darkTabBar: false }, 0], [{ darkTabBar: true }, 1],
    [{ darkTabBar: true, tabBarShade: 0.35 }, 0.35],
    [{ tabBarShade: 8 }, 1], [{ tabBarShade: -1 }, 0],
    [{ tabBarShade: "bad", darkTabBar: false }, 0],
  ]) {
    stored = JSON.stringify(saved);
    delete require.cache[require.resolve("./settings.ts")];
    const reloaded = require("./settings.ts");
    await reloaded.savePreferences({ showSavings: true });
    assert.equal(reloaded.usePreferences().values.tabBarShade, expected, "Colour preferences migrate and rehydrate safely");
  }
  console.log("Settings persistence, concurrent writes, failure and retry checks passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
