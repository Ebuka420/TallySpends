/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');

function compiledTokens(platform) {
  const filename = path.resolve(__dirname, 'tokens.ts');
  const { code } = babel.transformSync(fs.readFileSync(filename, 'utf8'), {
    filename, configFile: false, babelrc: false, presets: ['babel-preset-expo'],
    caller: { name: 'metro', bundler: 'metro', platform, engine: 'hermes', isDev: true, isNodeModule: false, projectRoot: path.resolve(__dirname, '../..') },
  });
  const m = { exports: {} };
  new Function('module', 'exports', code)(m, m.exports);
  return m.exports;
}

for (const platform of ['ios', 'android']) test(`${platform}: serialized entrance worklets run without JS lexical scope`, () => {
  const tokens = compiledTokens(platform);
  function nativeCall(name, ...args) {
    const fn = tokens[name];
    assert.equal(typeof fn.__initData?.code, 'string', 'Must test the installed Expo Worklets transform');
    // This context deliberately has no MOTION global. Native UI runtimes only
    // receive the serialized closure, not the JS module's lexical environment.
    const isolated = vm.runInNewContext(fn.__initData.code);
    return isolated.call({ __closure: fn.__closure }, ...args);
  }
  assert.equal(nativeCall('motionProgress', 180, 0), .875);
  assert.equal(nativeCall('motionProgress', 100, 0, 200), .875);
  for (const start of Object.values(tokens.HOME_STAGES)) {
    let previous = 0;
    for (let time = 0; time <= tokens.MOTION.duration.entrance; time += 10) {
      const p = nativeCall('motionProgress', time, start);
      assert.ok(Number.isFinite(p) && p >= previous && p <= 1); previous = p;
    }
    assert.equal(nativeCall('motionProgress', tokens.MOTION.duration.entrance, start), 1);
  }
  assert.equal(nativeCall('settledProgress', 0, 90), 0);
  assert.equal(nativeCall('settledProgress', 860, 90), 1);
  const card = nativeCall('cardMotion', 365, 1, 365, false);
  assert.equal(card.scale, 1); assert.equal(card.parallax, 0);
});
