const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");

function mountReplay() {
  let cursor = 0;
  const state = [];
  const exits = [];
  const router = { canGoBack: () => true, back: () => exits.push("back") };
  // Only presentation components are available. Importing a live store or
  // session action in the replay would fail this test.
  const modules = {
    react: { useState(initial) {
      const slot = cursor++;
      if (slot === state.length) state.push(initial);
      return [state[slot], next => { state[slot] = next; }];
    } },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "expo-router": { useRouter: () => router },
    "react-native": { Pressable: "Pressable", Text: "Text", View: "View", StyleSheet: { create: values => values } },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView", SafeAreaProvider: "SafeAreaProvider" },
    "../components/AuthScreen": { AuthForm: "AuthForm" },
    "../components/onboarding/OnboardingScreen": { IntroSlides: "IntroSlides" },
    "../components/onboarding/SetupSteps": {
      BirthdayStep: "BirthdayStep", JobStep: "JobStep", GoalsStep: "GoalsStep", CompletionStep: "CompletionStep",
    },
    "../components/PinScreen": { __esModule: true, default: "PinScreen" },
    "../components/StartupScreen": { __esModule: true, default: "StartupScreen" },
    "../src/onboarding/brand": { ONBOARDING_THEME: {} },
    "../src/startup/LaunchPresentation": {},
  };
  const source = fs.readFileSync(require.resolve("../../app/intro-preview.tsx"), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  const exports = {};
  new Function("require", "exports", outputText)(name => {
    assert.ok(Object.hasOwn(modules, name), "Unexpected replay dependency " + name);
    return modules[name];
  }, exports);
  const render = () => { cursor = 0; return exports.default(); };
  function find(node, type) {
    if (!React.isValidElement(node)) return;
    if (node.type === type) return node.props;
    return React.Children.toArray(node.props.children).map(child => find(child, type)).find(Boolean);
  }
  return { render, step: type => find(render(), type), exits };
}

test("replay uses temporary choices, bypasses live registration and never takes a PIN", async () => {
  const { render, step, exits } = mountReplay();
  render().props.open("login");
  assert.equal(step("AuthForm").mode, "login");
  step("AuthForm").preview.open("signup");
  assert.equal(step("AuthForm").mode, "signup");
  assert.equal(step("AuthForm").session, undefined);
  step("AuthForm").preview.next();
  assert.equal(step("BirthdayStep").dateOfBirth, undefined);
  await step("BirthdayStep").saveOnboardingBirthday("2000-02-29");
  await step("JobStep").setEmploymentStatus("student");
  await step("JobStep").saveSetupStage("birthday");
  assert.equal(step("BirthdayStep").dateOfBirth, "2000-02-29");
  await step("BirthdayStep").saveSetupStage("job");
  assert.equal(step("JobStep").employmentStatus, "student");
  await step("JobStep").saveSetupStage("goals");
  const goals = ["track_spending", "save_money"];
  await step("GoalsStep").setOnboardingGoals(goals);
  await step("GoalsStep").saveSetupStage("pin");
  assert.equal(step("PinScreen").preview, true);
  assert.deepEqual(exits, []);
  const fresh = mountReplay();
  fresh.render().props.open("birthday");
  assert.equal(fresh.step("BirthdayStep").dateOfBirth, undefined);
});

test("replay completion exits to the previous screen", async () => {
  const { render, step, exits } = mountReplay();
  render().props.open("complete");
  const end = step("CompletionStep");
  assert.equal(end.preview, true);
  await end.completeOnboarding();
  end.onFinish();
  assert.deepEqual(exits, ["back"]);
});
