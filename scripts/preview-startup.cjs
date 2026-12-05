// Local-only storyboard from the actual SVG component. No app routes, credentials,
// backend requests, build or deployment. Run: node scripts/preview-startup.cjs
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '..');
const cache = new Map();
const svgTags = { Circle: 'circle', ClipPath: 'clipPath', Defs: 'defs', G: 'g', Image: 'image', LinearGradient: 'linearGradient', Mask: 'mask', Path: 'path', Rect: 'rect', Stop: 'stop' };
function svg(tag) {
  return ({ animatedProps, accessible, maskType, onLoad, ...props }) => React.createElement(tag, {
    ...props, ...animatedProps, ...(maskType ? { style: { maskType } } : {}),
  });
}
function load(filename) {
  if (cache.has(filename)) return cache.get(filename);
  if (filename.endsWith('.png')) return `data:image/png;base64,${fs.readFileSync(filename).toString('base64')}`;
  const m = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const req = name => {
    if (name === 'react-native-reanimated') return { __esModule: true, default: { createAnimatedComponent: c => c }, useAnimatedProps: fn => fn() };
    if (name === 'react-native-svg') return { __esModule: true, default: svg('svg'), ...Object.fromEntries(Object.entries(svgTags).map(([k, v]) => [k, svg(v)])) };
    if (name.startsWith('.')) {
      const full = path.resolve(path.dirname(filename), name);
      return load(path.extname(full) ? full : full + '.ts');
    }
    return require(name);
  };
  new Function('require', 'module', 'exports', js)(req, m, m.exports); cache.set(filename, m.exports); return m.exports;
}
const Mark = load(path.join(root, 'components/AnimatedLaunchMark.tsx')).default;
const { LAUNCH, revealAt } = load(path.join(root, 'src/startup/motion.ts'));
const { THEME_PALETTES } = load(path.join(root, 'src/theme.ts'));
const frames = [[200, false], [600, false], [1150, false], [1700, false], [2190, false], [2540, true]];
const cards = frames.map(([time, dark], i) => {
  const theme = THEME_PALETTES.aurora.light;
  const mark = renderToStaticMarkup(React.createElement(Mark, { clock: { value: time }, size: 150, dark, onLoad() {} }), { identifierPrefix: 'frame' + i });
  const name = revealAt(time, LAUNCH.wordmarkStart, LAUNCH.wordmarkDuration);
  const seedOpacity = revealAt(time, 0, 200) * (1 - revealAt(time, 1000, 300));
  const seedX = 150 * (28 / 288) * revealAt(time, 480, 520);
  const seedY = 150 * (5 / 288) * revealAt(time, 480, 520);
  return `<article style="background:${dark ? LAUNCH.dark : LAUNCH.light};color:${theme.textPrimary}"><div class="composition"><div class="mark">${mark}<i style="background:${theme.accent};opacity:${seedOpacity};transform:translate(${seedX}px,${seedY}px)"></i></div><div class="mask"><strong style="opacity:${name};transform:translateY(${16 * (1 - name)}px)">TallySpends</strong></div></div><small>${time} ms · ${dark ? 'Dark app preference / white launch' : 'White launch'}</small></article>`;
}).join('');
const html = `<!doctype html><html><meta charset="utf-8"><title>TallySpends launch storyboard</title><style>
*{box-sizing:border-box}body{margin:0;padding:24px;background:#e5e2e8;color:#28232d;font-family:system-ui,sans-serif}h1{font-size:20px;margin:0 0 8px}p{font-size:13px;margin:0 0 22px}main{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}article{height:265px;border-radius:18px;position:relative;display:grid;place-items:center}.composition{display:flex;align-items:center;flex-direction:column}.mark{position:relative;height:150px}i{position:absolute;left:calc(50% - 4px);top:calc(50% - 4px);width:8px;height:8px;border-radius:50%}.mask{overflow:hidden;padding:4px 0}strong{display:block;font-size:26px;line-height:36px;font-weight:800;letter-spacing:-.8px}small{position:absolute;bottom:12px;left:18px;font-size:11px;opacity:.6}
</style><h1>TallySpends · Launch study</h1><p>Frames rendered from AnimatedLaunchMark.tsx and the original master. Native motion and handoff require device QA.</p><main>${cards}</main></html>`;
const output = path.join(root, '.expo/startup-preview.html');
fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, html);
console.log(output);
