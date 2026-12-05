const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { authenticatedLanding, authenticatedNavigationTarget, canAccessEmailVerification, canAccessOnboarding, canAccessOnboardingStage, confirmOnboardingSession, onboardingIndexTarget, onboardingRoute, shouldResumeIncompleteSetupBeforePin } = require('./access.ts');

const progress = stage => ({ version: 2, goals: [], employment: null, stage, completed: false });

test('unauthenticated or expired sessions cannot enter onboarding through direct navigation', () => {
  assert.equal(canAccessOnboarding({ authenticated: false, hasSession: false, incomplete: true, unlocked: false, emailVerified: true }), false);
  assert.equal(canAccessOnboarding({ authenticated: true, hasSession: false, incomplete: true, unlocked: true, emailVerified: true }), false);
  assert.equal(canAccessOnboarding({ authenticated: true, hasSession: true, incomplete: false, unlocked: true, emailVerified: true }), false);
});

test('a newly authenticated registration can enter only its incomplete onboarding stage', () => {
  assert.equal(canAccessOnboarding({ authenticated: false, hasSession: true, incomplete: true, unlocked: false, emailVerified: true }), true);
  assert.equal(onboardingRoute(progress('job'), true), '/onboarding/job');
  assert.equal(onboardingRoute(progress('pin'), true), '/onboarding/pin');
  assert.equal(onboardingRoute(progress('goals'), false), null);
});

test('new-account routing requires confirmed email and then resumes the persisted stage', () => {
  const input = {
    authenticated: false, hasSession: true, unlocked: false, setupLoading: false,
    setupIncomplete: true, emailVerified: false, stage: 'job', topLevelGroup: 'auth',
  };
  assert.equal(canAccessEmailVerification({ authenticated: false, hasSession: true, incomplete: true, unlocked: false }), true);
  assert.equal(canAccessOnboarding({ authenticated: false, hasSession: true, incomplete: true, unlocked: false, emailVerified: false }), false);
  assert.equal(authenticatedNavigationTarget(input), '/verify-email');
  input.topLevelGroup = 'verify-email';
  assert.equal(authenticatedNavigationTarget(input), null);
  input.emailVerified = true;
  assert.equal(authenticatedNavigationTarget(input), '/onboarding/job');
  assert.equal(canAccessOnboarding({ authenticated: false, hasSession: true, incomplete: true, unlocked: false, emailVerified: true }), true);
});

test('returning users resume incomplete setup after unlock or enter the dashboard', () => {
  assert.equal(authenticatedLanding(progress('job'), true), '/onboarding/job');
  assert.equal(authenticatedLanding({ ...progress('complete'), completed: true }, true), '/(tabs)');
  assert.equal(authenticatedLanding(progress('goals'), false), '/(tabs)');
  assert.equal(canAccessOnboarding({ authenticated: true, hasSession: true, incomplete: true, unlocked: false, emailVerified: true }), false);
  assert.equal(canAccessOnboarding({ authenticated: true, hasSession: true, incomplete: true, unlocked: true, emailVerified: true }), true);
});

test('only the persisted onboarding stage is routable for the authenticated setup owner', () => {
  assert.equal(canAccessOnboardingStage('job', 'job', true), true);
  assert.equal(canAccessOnboardingStage('pin', 'job', true), false);
  assert.equal(canAccessOnboardingStage('job', 'job', false), false);
});

test('navigation waits for setup hydration and delegates stage routing to the onboarding fallback', () => {
  const input = {
    authenticated: true, hasSession: true, unlocked: true, setupLoading: true, setupIncomplete: false,
    emailVerified: true, stage: 'goals', topLevelGroup: 'onboarding',
  };
  assert.equal(authenticatedNavigationTarget(input), null);
  assert.equal(onboardingIndexTarget(false, false, 'goals'), null);
  input.setupLoading = false;
  input.setupIncomplete = true;
  assert.equal(authenticatedNavigationTarget(input), null);
  assert.equal(onboardingIndexTarget(true, true, 'goals'), '/onboarding/goals');

  for (const stage of ['job', 'pin', 'complete']) {
    input.stage = stage;
    assert.equal(authenticatedNavigationTarget(input), null, 'the root layout must not compete with nested stage navigation');
    assert.equal(onboardingIndexTarget(true, true, stage), `/onboarding/${stage}`);
    for (let render = 0; render < 20; render++) {
      assert.equal(authenticatedNavigationTarget(input), null);
      assert.equal(onboardingIndexTarget(true, true, stage), `/onboarding/${stage}`);
    }
  }
});

test('fresh, invalid, returning and completed sessions reach one stable root destination', () => {
  const input = {
    authenticated: false, hasSession: false, unlocked: false, setupLoading: false, setupIncomplete: true,
    emailVerified: false, stage: 'goals', topLevelGroup: 'auth',
  };
  assert.equal(authenticatedNavigationTarget(input), null, 'invalid credentials without a session stay on auth');
  input.hasSession = true;
  assert.equal(authenticatedNavigationTarget(input), '/verify-email', 'a valid new-account session must verify email before setup');
  input.authenticated = true;
  input.emailVerified = true;
  input.unlocked = false;
  input.topLevelGroup = 'unlock';
  assert.equal(authenticatedNavigationTarget(input), null, 'valid sessions still require PIN unlock');
  input.unlocked = true;
  assert.equal(authenticatedNavigationTarget(input), '/onboarding/goals');
  input.setupIncomplete = false;
  assert.equal(authenticatedNavigationTarget(input), '/(tabs)');
  input.topLevelGroup = '(tabs)';
  for (let render = 0; render < 20; render++) assert.equal(authenticatedNavigationTarget(input), null);
});

test('employment, goals and PIN are independently guarded in sequence', () => {
  const stages = ['job', 'goals', 'pin'];
  assert.deepEqual(stages.map(stage => canAccessOnboardingStage(stage, 'job', true)), [true, false, false]);
  assert.deepEqual(stages.map(stage => canAccessOnboardingStage(stage, 'goals', true)), [false, true, false]);
  assert.deepEqual(stages.map(stage => canAccessOnboardingStage(stage, 'pin', true)), [false, false, true]);
});

test('a saved signup before PIN resumes verification or onboarding without opening protected screens', () => {
  assert.equal(shouldResumeIncompleteSetupBeforePin({ incomplete: true, hasPin: false }), true);
  assert.equal(shouldResumeIncompleteSetupBeforePin({ incomplete: true, hasPin: true }), false);
  assert.equal(shouldResumeIncompleteSetupBeforePin({ incomplete: false, hasPin: false }), false);
});

test('expired sessions and owner changes stop onboarding before progress is accepted', async () => {
  await assert.rejects(confirmOnboardingSession('id:1', () => 'id:1', async () => ({ status: 401 })), /session expired/);
  let owner = 'id:1';
  await assert.rejects(confirmOnboardingSession('id:1', () => owner, async () => {
    owner = 'id:2';
    return { status: 200 };
  }), /account changed/);
});
