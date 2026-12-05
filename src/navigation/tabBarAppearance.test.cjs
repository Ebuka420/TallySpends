const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { tabBarColors, tabBarMetrics, TAB_BAR_HEIGHT, TAB_BAR_PADDING } = require('./tabBarAppearance.ts');
const { getThemePalette, THEME_IDS, withAlpha } = require('../theme.ts');

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const luminance = values => values.map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)
  .reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);

test('all five tab targets and the sliding circle fit narrow phones and tablets', () => {
  for (const width of [280, 320, 360, 390, 430, 768, 1024]) {
    const m = tabBarMetrics(width);
    assert.ok(m.width <= width - 32);
    assert.ok(m.tabWidth >= 44, 'Touch targets stay usable');
    assert.equal(m.selectionTop * 2 + m.selectionSize, TAB_BAR_HEIGHT);
    assert.ok(m.selectionTop >= 4);
    for (let i = 0; i < 5; i++) {
      const left = TAB_BAR_PADDING + (m.tabWidth - m.selectionSize) / 2 + i * m.tabWidth;
      assert.ok(left >= TAB_BAR_PADDING - .001);
      assert.ok(left + m.selectionSize <= m.width - TAB_BAR_PADDING + .001);
    }
  }
});

test('theme depth slider keeps icons and the selection readable across all themes and transparency levels', () => {
  for (const id of THEME_IDS) for (const mode of ['light', 'dark']) {
    const theme = getThemePalette(id, mode);
    for (const opacity of [.2, .5, .72, 1]) for (let n = 0; n <= 100; n++) {
      const colors = tabBarColors(theme, n / 100, opacity);
      const [r, g, b, alpha] = colors.background.match(/[\d.]+/g).map(Number);
      const visible = rgb(theme.background).map((v, i) => [r, g, b][i] * alpha + v * (1 - alpha));
      assert.ok(contrast(rgb(colors.inactive), visible) >= 3, `Inactive icons: ${mode}/${n}/${opacity}`);
      assert.ok(contrast(rgb(colors.selection), visible) >= 3, `Selection circle: ${mode}/${n}/${opacity}`);
      assert.ok(contrast(rgb(colors.active), rgb(colors.selection)) >= 4.5);
    }
    if (mode === 'light') assert.equal(tabBarColors(theme, 0, 1).background, withAlpha(theme.accentSoft, 1));
    assert.equal(tabBarColors(theme, 1, 1).background, withAlpha(theme.hero, 1));
  }
});

test('switching themes recolours the bar and selection without resetting the saved depth or opacity', () => {
  for (const mode of ['light', 'dark']) for (const depth of [0, .5, 1]) {
    const colors = THEME_IDS.map(id => tabBarColors(getThemePalette(id, mode), depth, .72));
    assert.equal(new Set(colors.map(color => color.background)).size, THEME_IDS.length);
    assert.ok(new Set(colors.map(color => color.selection)).size > 1);
    assert.ok(colors.every(color => color.background.endsWith(',0.72)')));
  }
});
