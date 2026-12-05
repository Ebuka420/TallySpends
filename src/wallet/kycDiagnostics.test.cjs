const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText, file);
const {logKycNavigationBlocked, sanitizedKycNavigationUrl} = require('./kycDiagnostics.ts');
const {dojahNavigationRejection} = require('./dojah.ts');

test('blocked navigation diagnostics redact identity, credentials, query and fragment in both log and display', () => {
  const records = [];
  const previous = console.info;
  console.info = (...args) => records.push(args.join(' '));
  try {
    const display = logKycNavigationBlocked({
      url: 'https://secret-user:secret-password@liveness.dojah.services/active_liveness/embed/22222222222?token=secret-token&email=private@example.test#secret-fragment',
      mainDocumentURL: 'https://identity.dojah.io/private-reference?reference_id=private-id',
      isTopFrame: false, hasTargetFrame: true,
    }, 'embed_path_not_allowed');
    const output = records.join(' ') + display;
    for (const secret of ['secret-user','secret-password','22222222222','secret-token','private@example.test','secret-fragment','private-reference','private-id']) assert.equal(output.includes(secret), false);
    assert.match(output, /liveness\.dojah\.services/);
    assert.match(output, /active_liveness\/embed\/\[redacted\]/);
    assert.match(output, /embed_path_not_allowed/);
    assert.equal(output.includes('https:'), true);
  } finally { console.info = previous; }
});

test('opaque URLs never leak nested identifiers and missing frame metadata is distinguishable', () => {
  for (const url of ['blob:https://identity.dojah.io/private-reference', 'data:text/html,private-identity', 'file:///private-identity', 'not a URL private-identity']) {
    assert.equal(JSON.stringify(sanitizedKycNavigationUrl(url)).includes('private-'), false);
  }
  const url = 'https://liveness.dojah.services/active_liveness/embed?host=https%3A%2F%2Fidentity.dojah.io';
  assert.equal(dojahNavigationRejection({url}), 'child_frame_not_confirmed');
  assert.equal(dojahNavigationRejection({url, isTopFrame: true}), 'child_frame_not_confirmed');
  assert.equal(dojahNavigationRejection({url, isTopFrame: false}), null);
  assert.equal(dojahNavigationRejection({url: url + '/', isTopFrame: false}), 'embed_host_mismatch');
  assert.equal(dojahNavigationRejection({url, isTopFrame: false, mainDocumentURL: 'https://liveness.dojah.services/'}), 'parent_not_allowed');
  assert.equal(dojahNavigationRejection({url: 'about:blank', isTopFrame: false}), 'origin_not_allowed');
});
