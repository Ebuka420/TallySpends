const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function harness(available = true) {
  let now = 1000, listener, haptics = 0, plays = 0, removed = 0, seekWait = null;
  const modes = [], app = { currentState: 'active', addEventListener: (_, fn) => { listener = fn; } }, loaded = { exports: {} };
  const player = { isLoaded: true, volume: 0, seekTo: async () => { if (seekWait) await seekWait; }, play: () => plays++, remove: () => removed++ };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(require.resolve('./selection.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module: loaded, exports: loaded.exports, Date: { now: () => now }, require(name) {
      if (name === 'react-native') return { AppState: app, Platform: { OS: 'ios' } };
      if (name === 'expo') return { requireOptionalNativeModule: () => available ? {} : null };
      if (name === 'expo-haptics') return { selectionAsync: async () => { haptics++; } };
      if (name === 'expo-audio') return { setAudioModeAsync: async mode => modes.push(mode), createAudioPlayer: () => player };
      if (name.endsWith('.wav')) return 1;
      throw Error(name);
    },
  });
  return { ...loaded.exports, modes, player, advance: () => { now += 100; }, background: () => { app.currentState = 'background'; listener?.('background'); }, seekWait: promise => { seekWait = promise; }, counts: () => ({ haptics, plays, removed }) };
}
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

test('selection ticks respect silent mode, mix with other audio and throttle rapid scroll events', async () => {
  const h = harness(); await h.prepareSelectionFeedback();
  h.selectionFeedback(); h.selectionFeedback(); await flush();
  assert.deepEqual(h.counts(), { haptics: 1, plays: 1, removed: 0 });
  assert.equal(h.modes[0].playsInSilentMode, false); assert.equal(h.modes[0].interruptionMode, 'mixWithOthers');
  assert.equal(h.modes[0].shouldPlayInBackground, false);
  h.advance(); h.selectionFeedback(); await flush(); assert.equal(h.counts().plays, 2);
});
test('backgrounding releases audio and cancels an in-flight tick without playing later', async () => {
  const h = harness(); await h.prepareSelectionFeedback();
  let release; h.seekWait(new Promise(resolve => { release = resolve; }));
  h.selectionFeedback(); await flush(); h.background(); release(); await flush();
  assert.deepEqual(h.counts(), { haptics: 1, plays: 0, removed: 1 });
  h.advance(); h.selectionFeedback(); await flush(); assert.equal(h.counts().haptics, 1);
});
test('older native builds retain haptic selection feedback without the new audio module', async () => {
  const h = harness(false); h.selectionFeedback(); await flush();
  assert.deepEqual(h.counts(), { haptics: 1, plays: 0, removed: 0 });
});
