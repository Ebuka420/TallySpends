const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const drag = require('./selectionDrag.ts');

test('horizontal selection gestures leave taps, vertical scrolling and multi-touch alone', () => {
  assert.equal(drag.isSelectionDrag(5, 0, 1), false);
  assert.equal(drag.isSelectionDrag(18, 30, 1), false);
  assert.equal(drag.isSelectionDrag(30, 2, 2), false);
  assert.equal(drag.isSelectionDrag(30, 2, 1), true);
});
test('drag selection follows distance, supports a short flick and never wraps outside the bar', () => {
  assert.equal(drag.draggedSelection(1, 120, 50, 5), 3);
  assert.equal(drag.draggedSelection(2, -120, 50, 5), 0);
  assert.equal(drag.draggedSelection(4, 400, 50, 5), 4);
  assert.equal(drag.draggedSelection(1, 15, 50, 5, .8), 2);
  assert.equal(drag.draggedSelection(1, 5, 50, 5, .8), 1);
  assert.equal(drag.draggedSelection(1, 400, 0, 5), 1);
});
function hook(accept = true) {
  const loaded = { exports: {} }, calls = [], feedback = [];
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(require.resolve('./useSlidingSelection.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module: loaded, exports: loaded.exports, require(name) {
      if (name === 'react') return { useEffect: fn => fn(), useMemo: fn => fn(), useRef: value => ({ current: value }) };
      if (name === 'react-native') return { PanResponder: { create: panHandlers => ({ panHandlers }) } };
      if (name === 'react-native-reanimated') return { cancelAnimation() {}, useSharedValue: value => ({ value }), withSpring: value => value };
      if (name === '../motion/Motion') return { useMotionReduced: () => false };
      if (name === '../motion/tokens') return { MOTION: { spring: {} } };
      if (name === '../feedback/selection') return { selectionFeedback: () => feedback.push('tick') };
      if (name === './selectionDrag') return drag;
      throw Error(name);
    },
  });
  return { ...loaded.exports.useSlidingSelection(1, 5, 50, next => { calls.push(next); return accept; }), calls, feedback };
}
test('indicator follows the finger, commits once on release and rolls back cancelled gestures', () => {
  const h = hook(), p = h.panHandlers;
  p.onPanResponderGrant(); p.onPanResponderMove(null, { dx: 80 });
  assert.equal(h.position.value, 2.6); assert.equal(h.calls.length, 0);
  p.onPanResponderRelease(null, { dx: 80, vx: 0 }); assert.deepEqual(h.calls, [3]); assert.equal(h.feedback.length, 1);
  const cancelled = hook(); cancelled.panHandlers.onPanResponderGrant(); cancelled.panHandlers.onPanResponderMove(null, { dx: 60 }); cancelled.panHandlers.onPanResponderTerminate();
  assert.equal(cancelled.position.value, 1); assert.equal(cancelled.calls.length, 0);
  const short = hook(); short.panHandlers.onPanResponderGrant(); short.panHandlers.onPanResponderRelease(null, { dx: 10, vx: 0 });
  assert.equal(short.calls.length, 0); assert.equal(short.position.value, 1);
});
test('a prevented navigation restores the active indicator and taps remain available', () => {
  const h = hook(false); h.select(3); assert.equal(h.position.value, 1); assert.equal(h.feedback.length, 0);
  const accepted = hook(); accepted.select(2); assert.equal(accepted.position.value, 2); assert.equal(accepted.feedback.length, 1);
});
