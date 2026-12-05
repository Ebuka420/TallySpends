/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');

// Execute the actual hooks/components with deterministic clocks, native events
// and no network. This tests lifecycle and privacy, not device frame rate.
function harness(filename, initialProps, reduced = false, component = 'HomeMotionProvider') {
  const slots = [], contexts = [], animations = new Map(), timers = new Map(), listeners = new Map();
  let cursor = 0, effects = [], tree, dirty = true, props = initialProps, sequence = 0;
  const slot = create => slots[cursor++] ?? (slots[cursor - 1] = create());
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const hooks = { ...React,
    createContext(value) { const c = { value, Provider: 'Provider' }; contexts.push(c); return c; },
    useContext: c => c.value,
    useState(initial) { const s = slot(() => ({ value: typeof initial === 'function' ? initial() : initial })); return [s.value, next => { const v = typeof next === 'function' ? next(s.value) : next; if (!Object.is(v, s.value)) { s.value = v; dirty = true; } }]; },
    useRef: current => slot(() => ({ current })),
    useMemo(fn, deps) { const s = slot(() => ({})); if (!same(s.deps, deps)) { s.deps = deps; s.value = fn(); } return s.value; },
    useCallback(fn, deps) { return hooks.useMemo(() => fn, deps); },
    useEffect(fn, deps) { const s = slot(() => ({})); if (!same(s.deps, deps)) { s.deps = deps; effects.push(() => { s.cleanup?.(); s.cleanup = fn(); }); } },
  };
  const shared = initial => {
    let value = initial;
    const s = { get value() { return value; }, set value(v) { animations.delete(s); if (v?.animation) animations.set(s, v); else value = v; }, set(v) { s.value = v; } };
    return s;
  };
  const native = { AppState: { currentState: 'active', addEventListener: (_, fn) => { listeners.set(fn, fn); return { remove: () => listeners.delete(fn) }; } },
    AccessibilityInfo: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'ios' },
    Pressable: 'Pressable', View: 'View', Text: 'Text', ActivityIndicator: 'Loading', ScrollView: 'ScrollView',
    StyleSheet: { create: x => x }, useWindowDimensions: () => ({ width: 390, fontScale: 1 }) };
  const animated = { __esModule: true, default: { View: 'AnimatedView', FlatList: 'FlatList', createAnimatedComponent: x => x },
    Easing: { bezier: () => x => x, linear: x => x }, LinearTransition: { duration: () => 'Layout' },
    useSharedValue: initial => slot(() => shared(initial)), useAnimatedStyle: fn => fn(), useAnimatedScrollHandler: fn => fn,
    useReducedMotion: () => reduced, cancelAnimation: s => animations.delete(s),
    withDelay: (delay, animation) => ({ ...animation, delay }), withTiming: (to, config) => ({ animation: true, to, config }), withSpring: (to, config) => ({ animation: true, to, config }) };
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const m = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const req = name => {
      if (name === 'react') return hooks;
      if (name === 'react-native') return native;
      if (name === 'react-native-reanimated') return animated;
      if (name === 'expo-haptics') return { selectionAsync: async () => {} };
      if (name === '@expo/vector-icons') return { Ionicons: 'Icon' };
      if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ left: 0, right: 0 }) };
      if (name === 'react-native-svg') return { __esModule: true, default: 'Svg', Defs: 'Defs', Path: 'Path', Rect: 'Rect', Stop: 'Stop', LinearGradient: 'Gradient' };
      if (name.endsWith('/motion/Motion')) return { MotionPressable: 'Pressable', HomeStageView: 'Stage', useMotionReduced: () => reduced };
      if (name.endsWith('/banking/dashboard')) return { dashboardBankAccounts: accounts => accounts };
      if (name.endsWith('/banking/branding')) return { bankCardPalette: () => ({ background: '#222', ink: '#fff', border: '#333', badge: '#444' }) };
      if (name === './SmartCoachTutorialLayer') return { TutorialTarget: 'Target' };
      if (name === './BankLogo' || name === './BrandMark') return { __esModule: true, default: 'Logo' };
      if (name.startsWith('.')) return load(path.resolve(path.dirname(file), name + '.ts'));
      return require(name);
    };
    new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', code)(req, m, m.exports,
      fn => { const id = ++sequence; timers.set(id, fn); return id; }, id => timers.delete(id));
    cache.set(file, m.exports); return m.exports;
  }
  const module = load(path.resolve(__dirname, filename));
  const Component = module[component] || module.default;
  if (contexts.length) contexts[0].value = reduced;
  function render(next) {
    if (next) { props = { ...props, ...next }; dirty = true; }
    let count = 0;
    while (dirty) { assert.ok(++count < 20); dirty = false; cursor = 0; effects = []; tree = Component(props); effects.forEach(fn => fn()); }
    return tree;
  }
  function find(type, node = tree) {
    if (!node || typeof node !== 'object') return;
    if (node.type === type) return node;
    for (const child of React.Children.toArray(node.props?.children)) { const found = find(type, child); if (found) return found; }
  }
  return { render, find, module, animations,
    reduce(value) { reduced = value; if (contexts.length) contexts[0].value = value; return render({}); },
    app(state) { native.AppState.currentState = state; listeners.forEach(fn => fn(state)); },
    timers() { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } },
    get pendingTimers() { return timers.size; },
    unmount() { slots.forEach(s => s.cleanup?.()); },
  };
}

test('home entrance waits for unlock and visible home, then never replays on data/tab/resume/relock', () => {
  const h = harness('Motion.tsx', { unlocked: false, homeVisible: true });
  h.render(); assert.equal(h.animations.size, 0);
  h.render({ unlocked: true, homeVisible: false }); assert.equal(h.animations.size, 0);
  h.render({ homeVisible: true }); assert.equal(h.animations.size, 1);
  h.render({}); assert.equal(h.animations.size, 1);
  h.app('inactive'); assert.equal(h.animations.size, 0);
  h.app('active'); h.render({ homeVisible: false }); h.render({ homeVisible: true });
  h.render({ unlocked: false }); h.render({ unlocked: true }); assert.equal(h.animations.size, 0);
  assert.equal(h.render().props.value.clock.value, 860); h.unmount();
});

test('new authenticated owner can enter; reduced motion changes settle instantly and unmount cancels', () => {
  const h = harness('Motion.tsx', { unlocked: true, homeVisible: true }); h.render();
  assert.equal(h.animations.size, 1); h.reduce(true); assert.equal(h.animations.size, 0);
  assert.equal(h.render().props.value.clock.value, 860); h.reduce(false); assert.equal(h.animations.size, 0); h.unmount();
  const next = harness('Motion.tsx', { unlocked: true, homeVisible: true }); next.render(); assert.equal(next.animations.size, 1);
  next.app('inactive'); next.app('active'); assert.equal(next.animations.size, 0);
  next.render({ ownerKey: 'signed-out', unlocked: false }); assert.equal(next.animations.size, 0);
  next.render({ ownerKey: 'another-owner', unlocked: true }); assert.equal(next.animations.size, 1);
  next.unmount(); assert.equal(next.animations.size, 0);
  const reduced = harness('Motion.tsx', { unlocked: true, homeVisible: true }, true); reduced.render();
  assert.equal(reduced.animations.size, 0); assert.equal(reduced.render().props.value.clock.value, 860); reduced.unmount();
});

test('press feedback forwards refs and handlers immediately; reduced motion cancels its spring', () => {
  const calls = [], ref = { current: null };
  const h = harness('Motion.tsx', { ref, style: ({ pressed }) => ({ opacity: pressed ? .8 : 1 }),
    onPress: () => calls.push('press'), onPressIn: () => calls.push('in'), onPressOut: () => calls.push('out') }, false, 'MotionPressable');
  const node = h.render(); assert.equal(node.props.ref, ref);
  node.props.onPressIn({}); assert.equal(h.render().props.style[0].opacity, .8);
  h.render().props.onPress({}); assert.deepEqual(calls, ['in', 'press']);
  h.render().props.onPressOut({}); assert.equal(h.render().props.style[0].opacity, 1);
  assert.equal(h.animations.size, 1); h.reduce(true); assert.equal(h.animations.size, 0);
  h.render().props.onPressIn({}); assert.equal(h.animations.size, 0); h.unmount();
});

test('account content replacement does not retain an outgoing child, and moving content is inaccessible', () => {
  const h = harness('Motion.tsx', { identity: 'wallet', hidden: true, children: 'Wallet content' }, false, 'MotionSwap');
  assert.equal(h.render().props.pointerEvents, 'none'); assert.equal(h.render().props.importantForAccessibility, 'no-hide-descendants');
  const next = h.render({ identity: 'bank-a', hidden: false, children: 'Unavailable' });
  assert.equal(next.props.pointerEvents, 'auto'); assert.equal(next.props.children.key, 'bank-a');
  assert.equal(next.props.children.props.children, 'Unavailable'); assert.equal(next.props.children.props.visible, true); h.unmount();
});

function carousel(reduced = false) {
  const selected = [], moving = [], positions = [];
  const h = harness('../../components/DashboardBankCarousel.tsx', {
    accounts: [{ id: 'bank-a', bankName: 'Test account', currency: 'NGN', availableBalance: undefined }], selectedId: 'wallet',
    balance: 0, visible: false, theme: {}, onSelect: id => selected.push(id), onMovingChange: value => moving.push(value),
  }, reduced);
  h.render(); const list = () => h.find('FlatList');
  list().props.ref.current = { scrollToOffset: value => positions.push(value) };
  return { h, list, selected, moving, positions, stride: 390 * .91 + 10 };
}

test('loop carousel aligns its actual selected card, commits only on settling and recenters sentinels', () => {
  const { h, list, selected, moving, positions, stride } = carousel();
  list().props.onContentSizeChange(); assert.equal(positions.at(-1).offset, stride);
  list().props.onScrollBeginDrag(); assert.equal(moving.at(-1), true);
  list().props.onScroll({ contentOffset: { x: 1.7 * stride } }); assert.deepEqual(selected, []);
  list().props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 2 * stride } } });
  assert.deepEqual(selected, ['bank:bank-a']); assert.equal(moving.at(-1), false);
  h.render({ selectedId: 'bank:bank-a' });
  list().props.onScrollBeginDrag(); list().props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 3 * stride } } });
  assert.equal(selected.at(-1), 'wallet'); assert.equal(positions.at(-1).offset, stride);
  list().props.onScrollBeginDrag(); list().props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 0 } } });
  assert.equal(selected.at(-1), 'bank:bank-a'); assert.equal(positions.at(-1).offset, 2 * stride); h.unmount();
});

test('removed/reordered accounts and interrupted drags cannot commit an old pending timer', () => {
  const { h, list, selected, moving, positions } = carousel();
  list().props.onScrollBeginDrag(); list().props.onScrollEndDrag(); assert.equal(h.pendingTimers, 1);
  h.render({ accounts: [] }); assert.equal(h.pendingTimers, 0); h.timers();
  assert.deepEqual(selected, []); assert.equal(moving.at(-1), false); assert.equal(positions.at(-1).offset, 0);
  list().props.onScrollEndDrag(); h.unmount(); assert.equal(h.pendingTimers, 0);
});

test('reduced-motion account selectors snap immediately without leaving scoped information hidden', () => {
  const { h, selected, moving, positions, stride } = carousel(true);
  function buttons(node, found = []) { if (!node || typeof node !== 'object') return found; if (node.type === 'Pressable') found.push(node); React.Children.toArray(node.props?.children).forEach(n => buttons(n, found)); return found; }
  buttons(h.render()).find(n => n.props.accessibilityLabel === 'Next account').props.onPress();
  assert.equal(positions.at(-1).offset, stride * 2); assert.equal(positions.at(-1).animated, false);
  assert.deepEqual(selected, ['bank:bank-a']); assert.equal(moving.at(-1), false); h.unmount();
});

test('pagination indicators represent logical accounts only while sentinels keep unique card keys', () => {
  const { h, selected } = carousel(true);
  function collect(node, found = []) {
    if (!node || typeof node !== 'object') return found;
    if (typeof node.props?.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith('Show ')) found.push(node);
    React.Children.toArray(node.props?.children).forEach(child => collect(child, found));
    return found;
  }
  const indicators = collect(h.render());
  assert.equal(indicators.length, 2);
  assert.deepEqual(indicators.map(item => item.props.accessibilityState.selected), [true, false]);
  indicators[1].props.onPress();
  h.timers();
  assert.deepEqual(selected, ['bank:bank-a'], 'Tapping a logical indicator selects its corresponding account');
  const renderedCards = listItems(h);
  assert.equal(new Set(renderedCards.map(item => item.key)).size, renderedCards.length);
  h.unmount();
});

function listItems(h) {
  const list = h.find('FlatList');
  return list.props.data;
}

test('card balances are replaced immediately when hidden; unknown bank balances never borrow wallet data', () => {
  const { h, list } = carousel();
  const face = item => { const element = list().props.renderItem({ item, index: 1 }); return element.type(element.props); };
  const text = node => typeof node === 'string' ? node : React.Children.toArray(node?.props?.children).map(text).join(' ');
  assert.match(text(face({ id: 'tallyspends-overview' })), /\*{8}/);
  h.render({ visible: true }); assert.match(text(face({ id: 'tallyspends-overview' })), /0\.00/);
  const bank = { id: 'bank-a', account: { id: 'bank-a', bankName: 'Test account', currency: 'NGN' } };
  assert.match(text(face(bank)), /Balance unavailable/); assert.doesNotMatch(text(face(bank)), /0\.00/);
  h.render({ visible: false }); assert.doesNotMatch(text(face({ id: 'tallyspends-overview' })), /0\.00/); h.unmount();
});
