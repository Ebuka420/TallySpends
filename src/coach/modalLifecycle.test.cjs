const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { getCoachModalOpen, setCoachModalOpen, subscribeCoachModal } = require("./modalCoordinator.ts");

const root = path.resolve(__dirname, "../..");
const sheet = fs.readFileSync(path.join(root, "components/SmartCoachSheet.tsx"), "utf8");
const tutorial = fs.readFileSync(path.join(root, "components/SmartCoachTutorialLayer.tsx"), "utf8");
const radial = fs.readFileSync(path.join(root, "components/RadialFloatingBot.tsx"), "utf8");
const coordinator = fs.readFileSync(path.join(__dirname, "modalCoordinator.ts"), "utf8");

test("account changes keep the coach Modal mounted and hide it until owner state is reset", () => {
  assert.match(sheet, /return <AccountCoachSheet \{\.\.\.props\} owner=\{scope\} \/>/);
  assert.doesNotMatch(sheet, /<AccountCoachSheet key=/);
  assert.match(sheet, /const ownerReady = ownerRef\.current === owner/);
  assert.match(sheet, /visible=\{visible && ownerReady\}/);
});

test("switching coach owners aborts requests and clears account-scoped conversation state", () => {
  assert.match(sheet, /if \(ownerRef\.current === owner\) return/);
  assert.match(sheet, /request\.current\?\.abort\(\)/);
  assert.match(sheet, /setChat\(newConversation\(\)\)/);
  assert.match(sheet, /setAttachments\(\[\]\)/);
  assert.match(sheet, /setFailure\(null\)/);
  assert.match(sheet, /owner && ownerReady && chat\.messages\.length/);
});

test("an older coach request cannot clear or overwrite the active owner's request state", () => {
  assert.match(sheet, /if \(request\.current === controller\) \{\s*request\.current = null;\s*locked\.current = false;\s*setBusy\(false\);/);
});

test("tutorial Modal remains mounted while its tour is inactive", () => {
  assert.match(tutorial, /<Modal transparent statusBarTranslucent navigationBarTranslucent visible=\{visible\}/);
  assert.match(tutorial, /\{visible && <View/);
  assert.doesNotMatch(tutorial, /if \(!visible\) return null/);
});

test("the first-use tutorial waits while a Smart Coach or coach tool Modal is open", () => {
  assert.match(radial, /setCoachModalOpen\(activeModal !== null\)/);
  assert.match(radial, /setCoachModalOpen\(false\)/);
  assert.match(tutorial, /const coachModalOpen = useCoachModalOpen\(\)/);
  assert.match(tutorial, /if \(coachModalOpen\) return/);
  assert.match(tutorial, /const visible = !coachModalOpen &&/);
  assert.match(coordinator, /listeners\.forEach\(listener => listener\(\)\)/);
});

test("coach modal coordination publishes only real visibility changes", () => {
  const updates = [];
  const unsubscribe = subscribeCoachModal(() => updates.push(getCoachModalOpen()));
  setCoachModalOpen(false);
  setCoachModalOpen(true);
  setCoachModalOpen(true);
  setCoachModalOpen(false);
  unsubscribe();
  setCoachModalOpen(true);
  assert.deepEqual(updates, [true, false]);
  setCoachModalOpen(false);
});
