const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");

const filename = path.resolve(__dirname, "../../app/onboarding/_layout.tsx");
const source = fs.readFileSync(filename, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  },
}).outputText;

const Stack = Object.assign(() => null, { Protected: "Protected", Screen: "Screen" });
let state = { setupReady: false, onboardingStage: "job" };
const mocks = {
  react: { ...React, useMemo: callback => callback() },
  "expo-router": { Stack },
  "../../src/onboarding/brand": { ONBOARDING_THEME: { background: "#fff" } },
  "../../components/AuthBackdrop": { useReducedMotion: () => false },
  "../../src/onboarding/access": {
    canAccessOnboardingStage: (requested, current, ready) => ready && requested === current,
  },
  "../../src/store": { useAppStore: () => state },
};
const moduleInstance = { exports: {} };
new Function("require", "module", "exports", compiled)(
  name => mocks[name] || require(name),
  moduleInstance,
  moduleInstance.exports,
);
const indexFilename = path.resolve(__dirname, "../../app/onboarding/index.tsx");
const indexCompiled = ts.transpileModule(fs.readFileSync(indexFilename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
const indexMocks = {
  "expo-router": { Redirect: "Redirect" },
  "react-native": { ActivityIndicator: "ActivityIndicator", Text: "Text", View: "View" },
  "../../src/onboarding/brand": { ONBOARDING_THEME: { background: "#fff", accent: "#000", textSecondary: "#555" } },
  "../../src/onboarding/access": {
    onboardingIndexTarget: (ready, incomplete, stage) => ready && incomplete ? `/onboarding/${stage}` : null,
  },
  "../../src/store": { useAppStore: () => state },
};
const indexModule = { exports: {} };
new Function("require", "module", "exports", indexCompiled)(
  name => indexMocks[name] || require(name),
  indexModule,
  indexModule.exports,
);

function renderLayout(nextState) {
  state = nextState;
  return moduleInstance.exports.default();
}

function collectScreens(node, enabled = true, result = []) {
  if (!node || typeof node !== "object") return result;
  const isProtected = node.type === "Protected";
  const childEnabled = enabled && (!isProtected || node.props.guard);
  if (node.type === "Screen") result.push({ name: node.props.name, enabled, protectedParent: isProtected });
  React.Children.toArray(node.props?.children).forEach(child => collectScreens(child, childEnabled, result));
  return result;
}

test("the setup navigation always renders an unguarded index fallback during hydration", () => {
  const tree = renderLayout({ setupReady: false, onboardingStage: "job" });
  const screens = collectScreens(tree);
  assert.equal(moduleInstance.exports.unstable_settings.anchor, "index");
  assert.deepEqual(screens.find(screen => screen.name === "index"), { name: "index", enabled: true, protectedParent: false });
  assert.deepEqual(screens.filter(screen => ["birthday", "goals", "job", "pin", "complete"].includes(screen.name) && screen.enabled), []);
});

test("exactly the saved stage is available after hydration", () => {
  for (const stage of ["birthday", "job", "goals", "pin", "complete"]) {
    const screens = collectScreens(renderLayout({ setupReady: true, onboardingStage: stage }));
    const allowed = screens.filter(screen => screen.enabled && ["birthday", "goals", "job", "pin", "complete"].includes(screen.name));
    assert.deepEqual(allowed.map(screen => screen.name), [stage]);
    assert.ok(screens.some(screen => screen.name === "index" && screen.enabled && !screen.protectedParent));
  }
});

test("the index route waits during hydration and redirects once to the persisted stage", () => {
  state = { setupReady: false, setupLoading: true, setupIncomplete: false, onboardingStage: "job", setupError: "" };
  const loading = indexModule.exports.default();
  assert.equal(loading.type, "View");
  state = { setupReady: true, setupLoading: false, setupIncomplete: true, onboardingStage: "pin", setupError: "" };
  for (let render = 0; render < 20; render++) {
    const redirect = indexModule.exports.default();
    assert.equal(redirect.type, "Redirect");
    assert.equal(redirect.props.href, "/onboarding/pin");
  }
  state = { setupReady: false, setupLoading: false, setupIncomplete: false, onboardingStage: "complete", setupError: "" };
  assert.equal(indexModule.exports.default().type, "View");
});

test("PIN confirmation explicitly advances to completion only after secure PIN setup succeeds", async () => {
  const pinFilename = path.resolve(__dirname, "../../app/onboarding/pin.tsx");
  const pinCompiled = ts.transpileModule(fs.readFileSync(pinFilename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const routes = [], calls = [];
  let shouldFail = false;
  const PinScreen = "PinScreen";
  const pinMocks = {
    react: { ...React, useRef: current => ({ current }) },
    "react-native": { Alert: { alert() {} } },
    "expo-router": { useRouter: () => ({ replace: path => routes.push(path) }) },
    "../../components/PinScreen": { default: PinScreen },
    "../../src/onboarding/brand": { ONBOARDING_THEME: {} },
    "../../src/store": { useAppStore: () => ({
      configureOnboardingPin: async pin => {
        calls.push(pin);
        if (shouldFail) throw new Error("Secure storage unavailable");
      },
      saveSetupStage: async () => {},
    }) },
  };
  const pinModule = { exports: {} };
  new Function("require", "module", "exports", pinCompiled)(
    name => pinMocks[name] || require(name),
    pinModule,
    pinModule.exports,
  );
  const screen = pinModule.exports.default();
  await screen.props.onSubmit("123456");
  assert.deepEqual(calls, ["123456"]);
  assert.deepEqual(routes, ["/onboarding/complete"]);
  shouldFail = true;
  await assert.rejects(screen.props.onSubmit("654321"), /Secure storage unavailable/);
  assert.deepEqual(routes, ["/onboarding/complete"]);
});
