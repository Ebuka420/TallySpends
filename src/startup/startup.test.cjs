/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');

// Execute the real component with deterministic hook/effect and UI-clock adapters.
// This exercises lifecycle decisions, not native frame rate or SVG rendering.
function harness({ reduced = false, destinationReady = false, targetMark = null, expectsMark = false } = {}) {
  let slots = [], cursor = 0, dirty = true, tree, effects = [], calls = 0, hides = 0, reveals = 0;
  let motion = reduced, appListener;
  const timers = new Map(), frames = new Map(), animations = new Set();
  let nextId = 1;
  const slot = init => { const i = cursor++; return slots[i] ??= init(); };
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const hooks = {
    ...React,
    useState(initial) { const s = slot(() => ({ value: typeof initial === 'function' ? initial() : initial })); return [s.value, v => { const value = typeof v === 'function' ? v(s.value) : v; if (!Object.is(s.value, value)) { s.value = value; dirty = true; } }]; },
    useRef(initial) { return slot(() => ({ current: initial })); },
    useCallback(fn, deps) { const s = slot(() => ({})); if (!same(s.deps, deps)) { s.deps = deps; s.fn = fn; } return s.fn; },
    useEffect(fn, deps) { const s = slot(() => ({})); if (!same(s.deps, deps)) { s.deps = deps; effects.push(() => { s.cleanup?.(); s.cleanup = fn(); }); } },
  };
  function cancel(s) { for (const a of animations) if (a.shared === s) animations.delete(a); }
  const reanimated = {
    __esModule: true, default: { View: 'AnimatedView', Text: 'AnimatedText' },
    ReduceMotion: { Never: 'never', System: 'system' },
    Easing: { linear: x => x, cubic: x => x ** 3, inOut: x => x },
    useSharedValue(initial) {
      const ref = hooks.useRef(null);
      if (!ref.current) {
        let value = initial;
        ref.current = { get value() { return value; }, set value(v) {
          cancel(ref.current);
          if (v?.animation) animations.add({ ...v, shared: ref.current }); else value = v;
        } };
      }
      return ref.current;
    },
    useAnimatedStyle: fn => fn(), cancelAnimation: cancel,
    withTiming: (to, config, done) => ({ animation: true, to, config, done }),
    withSpring: (to, config) => ({ animation: true, to, config }),
    withDelay: (delay, animation) => ({ ...animation, delay }),
  };
  function load(filename) {
    const m = { exports: {} };
    const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const req = name => {
      if (name === 'react') return hooks;
      if (name === 'react-native') return { AppState: { addEventListener: (_, fn) => { appListener = fn; return { remove() { appListener = null; } }; } }, StyleSheet: { create: x => x, absoluteFill: {} }, Text: 'Text', View: 'View', useWindowDimensions: () => ({ width: 390, height: 844 }) };
      if (name === 'react-native-reanimated') return reanimated;
      if (name === 'react-native-worklets') return { scheduleOnRN: fn => fn() };
      if (name === 'expo-status-bar') return { StatusBar: 'StatusBar' };
      if (name.endsWith('/accessibility')) return { useReducedMotion: () => motion };
      if (name === './AnimatedLaunchMark') return { __esModule: true, default: 'LaunchMark' };
      if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name + '.ts'));
      return require(name);
    };
    new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', js)(req, m, m.exports,
      (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms }); return id; }, id => timers.delete(id),
      fn => { const id = nextId++; frames.set(id, fn); return id; }, id => frames.delete(id));
    return m.exports;
  }
  const Component = load(path.resolve(__dirname, '../../components/StartupScreen.tsx')).default;
  const props = { dark: false, destinationReady, targetMark, expectsMark, onReady: () => calls++, onRevealDestination: () => reveals++, onLayout: async () => { hides++; } };
  function render() {
    let loops = 0;
    while (dirty) {
      assert.ok(++loops < 20, 'effects must settle'); dirty = false; cursor = 0; effects = [];
      tree = Component(props); effects.forEach(fn => fn());
    }
    return tree;
  }
  function find(node, type) { if (!node || typeof node !== 'object') return; if (node.type === type) return node; for (const c of React.Children.toArray(node.props?.children)) { const found = find(c, type); if (found) return found; } }
  function complete(duration) {
    const a = [...animations].find(a => a.config.duration === duration && a.done);
    assert.ok(a, `expected a ${duration}ms animation`); animations.delete(a); a.shared.value = a.to; a.done(true); render();
  }
  return {
    render, complete,
    contains(type) { return !!find(tree, type); },
    async start({ asset = true } = {}) {
      render().props.onLayout(); if (asset) find(tree, 'LaunchMark').props.onLoad(); render();
      for (const [id, fn] of frames) { frames.delete(id); fn(); }
      await Promise.resolve(); await Promise.resolve(); render();
    },
    measure(target) { props.targetMark = target; dirty = true; render(); },
    ready(value = true) { props.destinationReady = value; dirty = true; render(); },
    async reduce(value) { motion = value; dirty = true; render(); await Promise.resolve(); render(); },
    app(state) { appListener(state); render(); },
    timer(ms) { for (const [id, t] of [...timers]) if (t.ms === ms) { timers.delete(id); t.fn(); } render(); },
    hasAnimation(ms) { return [...animations].some(a => a.config.duration === ms && a.done); },
    unmount() { slots.forEach(s => s.cleanup?.()); },
    get calls() { return calls; }, get hides() { return hides; }, get reveals() { return reveals; }, get pending() { return animations.size + timers.size + frames.size; },
  };
}

test('the splash stays logo-only during formation, slow startup and handoff', async () => {
  const h = harness({ expectsMark: true });
  await h.start();
  const check = () => {
    assert.equal(h.contains('LaunchMark'), true);
    assert.equal(h.contains('AnimatedText'), false);
    assert.equal(h.contains('Text'), false);
  };
  check();
  h.complete(2540); h.timer(5000); check();
  h.measure({ x: 120, y: 140, size: 122 }); h.ready(); check();
  h.complete(620); h.unmount();
});

test('fast initialization does not remove the opaque splash before formation and the exit finish', async () => {
  const h = harness({ destinationReady: true }); await h.start();
  assert.equal(h.hides, 1); assert.equal(h.calls, 0); assert.equal(h.reveals, 0);
  h.complete(2540); assert.equal(h.calls, 0); assert.equal(h.reveals, 1);
  h.complete(300); assert.equal(h.calls, 1); assert.equal(h.reveals, 1); h.unmount();
});
test('slow initialization holds the completed identity until a guarded destination has laid out', async () => {
  const h = harness(); await h.start(); h.complete(2540);
  assert.equal(h.hasAnimation(300), false); h.timer(5000); assert.equal(h.calls, 0); assert.equal(h.reveals, 0);
  h.ready(); assert.equal(h.reveals, 1); h.complete(300); assert.equal(h.calls, 1); h.unmount();
});
test('reduced motion skips formation and spring but still waits for the destination', async () => {
  const h = harness({ reduced: true }); await h.start();
  assert.equal(h.hasAnimation(2540), false); assert.equal(h.calls, 0);
  h.ready(); h.complete(0); assert.equal(h.calls, 1); h.unmount();
});
test('enabling reduced motion during drawing cancels the remaining formation', async () => {
  const h = harness({ destinationReady: true }); await h.start(); await h.reduce(true);
  assert.equal(h.hasAnimation(2540), false); h.complete(0); assert.equal(h.calls, 1); h.unmount();
});
test('app switching finishes the identity and returning never starts another formation', async () => {
  const h = harness(); await h.start(); h.app('background'); h.app('active');
  assert.equal(h.hasAnimation(2540), false); h.ready(); h.complete(300); assert.equal(h.calls, 1); h.unmount();
});
test('missing image load event cannot trap the user behind the splash', async () => {
  const h = harness({ destinationReady: true }); await h.start({ asset: false }); h.timer(1500);
  h.complete(300); assert.equal(h.calls, 1); h.unmount();
});
test('unmount cancels timers, frames, listeners and UI animations', async () => {
  const h = harness(); await h.start(); h.unmount(); assert.equal(h.pending, 0); assert.equal(h.calls, 0);
});
test('withdrawing destination readiness cancels the exit until the replacement is ready', async () => {
  const h = harness({ destinationReady: true }); await h.start(); h.complete(2540);
  h.ready(false); assert.equal(h.hasAnimation(300), false); assert.equal(h.calls, 0);
  h.ready(); h.complete(300); assert.equal(h.calls, 1); h.unmount();
});
test('native launch uses white surfaces in both appearances without a duplicate completed logo', () => {
  const app = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../app.json'), 'utf8'));
  const splash = app.expo.plugins.find(p => p[0] === 'expo-splash-screen')[1];
  assert.equal(splash.backgroundColor, '#FFFFFF'); assert.equal(splash.dark.backgroundColor, '#FFFFFF');
  assert.equal(splash.image, undefined); assert.equal(splash.dark.image, undefined);
});

test('actual navigation guards keep first-run, signed-out, locked and unlocked destinations separate', () => {
  const filename = path.resolve(__dirname, '../../app/_layout.tsx');
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const Stack = Object.assign(() => null, { Protected: 'Protected', Screen: 'Screen' });
  let unlocked = false, token = null, setupIncomplete = false, emailVerified = false;
  const stubs = {
    react: { ...React, useRef: current => ({ current }), useEffect() {} },
    'expo-router': { Stack, useSegments: () => ['(tabs)'], useRouter: () => ({ replace() {} }) },
    '../src/motion/Motion': { HomeMotionProvider: 'HomeMotionProvider', useMotionReduced: () => false },
    '../src/motion/tokens': { MOTION: { duration: { fast: 160, reveal: 280, page: 320 } } },
    'expo-splash-screen': { preventAutoHideAsync: async () => {}, setOptions() {} },
    'react-native': { View: 'View', Platform: { OS: 'ios' } },
    '../src/profile/repository': { getProfileSnapshot: () => ({ scope: 'test-account' }) },
    '../src/store': { useAppStore: () => ({ theme: { background: '#fff' }, token, setupIncomplete, setupLoading: false, onboardingStage: 'goals', personalization: { version: 1, goals: [], employment: null, stage: 'goals', completed: false } }) },
    '../components/EmailVerification': { EmailVerificationProvider: 'EmailVerificationProvider', useEmailVerification: () => ({ status: { emailVerified } }) },
    '../src/onboarding/access': {
      canAccessEmailVerification: input => input.hasSession && (input.authenticated ? input.unlocked : input.incomplete),
      canAccessOnboarding: input => input.hasSession && input.incomplete && input.emailVerified && (!input.authenticated || input.unlocked),
      authenticatedLanding: (progress, saved) => saved && !progress.completed ? `/onboarding/${progress.stage}` : '/(tabs)',
    },
    '../components/SecurityGate': { useSecurity: () => ({ unlocked }) },
    '../src/onboarding/brand': { ONBOARDING_THEME: { background: '#fff' } },
  };
  const m = { exports: {} };
  new Function('require', 'module', 'exports', '__DEV__', js + '\nexports.navigationForTest = AppNavigation;')(
    name => stubs[name] || (name === 'react/jsx-runtime' ? require(name) : { __esModule: true, default: 'Stub' }), m, m.exports, false);
  function routes(props) {
    const found = [];
    function visit(node) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'Protected' && !node.props.guard) return;
      if (node.type === 'Screen') {
        found.push(node.props.name);
        if (['auth', 'unlock'].includes(node.props.name)) {
          assert.equal(node.props.options.animation, 'none', 'Lock/logout must conceal protected outgoing content immediately');
        }
      }
      React.Children.toArray(node.props?.children).forEach(visit);
    }
    visit(m.exports.navigationForTest(props)); return found;
  }
  assert.deepEqual(routes({ isAuthenticated: false, introSeen: false, topLevelGroup: '(tabs)' }), ['intro']);
  assert.deepEqual(routes({ isAuthenticated: false, introSeen: true, topLevelGroup: '(tabs)' }), ['login', 'signup', 'auth']);
  token = 'session'; setupIncomplete = true;
  assert.deepEqual(routes({ isAuthenticated: false, introSeen: true, topLevelGroup: '(tabs)' }), ['login', 'signup', 'auth', 'verify-email']);
  emailVerified = true;
  assert.deepEqual(routes({ isAuthenticated: false, introSeen: true, topLevelGroup: '(tabs)' }), ['login', 'signup', 'auth', 'verify-email', 'onboarding']);
  assert.deepEqual(routes({ isAuthenticated: true, introSeen: true, topLevelGroup: '(tabs)' }), ['unlock']);
  assert.deepEqual(routes({ isAuthenticated: true, introSeen: false, topLevelGroup: 'wallet' }), ['unlock']);
  unlocked = true;
  const allowed = routes({ isAuthenticated: true, introSeen: true, topLevelGroup: 'verify-email' });
  assert.ok(allowed.includes('(tabs)')); assert.ok(allowed.includes('verify-email')); assert.ok(allowed.includes('wallet'));
  assert.ok(allowed.includes('onboarding'));
  assert.ok(!allowed.includes('unlock')); assert.ok(!allowed.includes('auth'));
  setupIncomplete = false;
  assert.ok(!routes({ isAuthenticated: true, introSeen: true, topLevelGroup: 'verify-email' }).includes('onboarding'));
  // Stale unlocked state cannot grant access after logout.
  token = null;
  assert.deepEqual(routes({ isAuthenticated: false, introSeen: true, topLevelGroup: 'wallet' }), ['login', 'signup', 'auth']);
});

test('a measured onboarding logo receives the full handoff after formation', async () => {
  const h = harness({ destinationReady: true, expectsMark: true, targetMark: { x: 140, y: 120, size: 100 } });
  await h.start(); h.complete(2540);
  assert.equal(h.calls, 0); assert.equal(h.reveals, 1);
  assert.equal(h.hasAnimation(620), true);
  h.complete(620); assert.equal(h.calls, 1); h.unmount();
});
test('reduced motion skips the travel to a measured destination', async () => {
  const h = harness({ destinationReady: false, reduced: true, expectsMark: true, targetMark: { x: 140, y: 120, size: 100 } });
  await h.start(); h.ready(); h.complete(0); assert.equal(h.calls, 1); h.unmount();
});

test('the handoff waits for a late logo measurement without replaying formation', async () => {
  const h = harness({ destinationReady: true, expectsMark: true });
  await h.start(); h.complete(2540);
  assert.equal(h.reveals, 0);
  h.measure({ x: 90, y: 140, size: 110 });
  assert.equal(h.reveals, 1);
  h.complete(620); assert.equal(h.calls, 1); h.unmount();
});
test('the splash falls back to a fade if the destination logo cannot be measured', async () => {
  const h = harness({ destinationReady: true, expectsMark: true });
  await h.start(); h.complete(2540); h.timer(850);
  h.complete(300); assert.equal(h.calls, 1); h.unmount();
});
test('PIN entry uses the same 620 ms logo handoff as onboarding instead of a fade', async () => {
  const h = harness({ destinationReady: true, targetMark: { x: 110, y: 150, size: 64 } });
  await h.start(); h.complete(2540);
  assert.equal(h.reveals, 1);
  assert.equal(h.calls, 0);
  assert.equal(h.hasAnimation(300), false);
  h.complete(620);
  assert.equal(h.calls, 1); h.unmount();
});
