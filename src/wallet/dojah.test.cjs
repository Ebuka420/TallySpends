const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, file) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
    file,
  );
const {
  createDojahWidgetMessageDispatcher,
  decodeDojahWidgetMessage,
  dojahWidgetUrl,
  isDojahWidgetUrl,
} = require("./dojah.ts");

test("liveness origin is allowed regardless of frame context; only non-dojah origins and credentials are rejected", () => {
  const {
    isDojahNavigationAllowed,
    dojahNavigationRejection,
  } = require("./dojah.ts");
  // The liveness origin is allowed from any frame context — the widget controls
  // when and how it navigates there; we do not constrain it further.
  const liveness =
    "https://liveness.dojah.services/active_liveness/embed?host=https%3A%2F%2Fidentity.dojah.io";
  assert.equal(isDojahNavigationAllowed({ url: liveness }), true);
  assert.equal(
    isDojahNavigationAllowed({ url: liveness, isTopFrame: false }),
    true,
  );
  assert.equal(
    isDojahNavigationAllowed({ url: liveness, isTopFrame: true }),
    true,
  );
  assert.equal(
    isDojahNavigationAllowed({
      url: liveness,
      mainDocumentURL: "https://evil.test",
    }),
    true,
  );
  // Any path under the liveness origin is allowed.
  assert.equal(
    isDojahNavigationAllowed({
      url: "https://liveness.dojah.services/other_path",
    }),
    true,
  );
  // Rejections: credentials, non-dojah origins, wrong scheme.
  assert.equal(
    isDojahNavigationAllowed({
      url: "https://user@liveness.dojah.services/embed",
    }),
    false,
  );
  assert.equal(
    isDojahNavigationAllowed({ url: "http://liveness.dojah.services/embed" }),
    false,
  );
  assert.equal(
    isDojahNavigationAllowed({
      url: "https://liveness.dojah.services.evil.test/embed",
    }),
    false,
  );
  assert.equal(isDojahNavigationAllowed({ url: "https://evil.test" }), false);
  assert.equal(
    isDojahNavigationAllowed({ url: "https://widget.dojah.io/embed" }),
    false,
  );
  assert.equal(
    dojahNavigationRejection({ url: "https://evil.test" }),
    "origin_not_allowed",
  );
  assert.equal(
    dojahNavigationRejection({ url: "https://user@identity.dojah.io/" }),
    "url_credentials",
  );
  assert.equal(isDojahWidgetUrl(liveness), false); // capture frame cannot impersonate widget callbacks
});

test("installed WebView dispatch keeps liveness in-frame instead of invoking Linking.openURL", async () => {
  const {
    DOJAH_NAVIGATION_ORIGINS,
    isDojahNavigationAllowed,
  } = require("./dojah.ts");
  const filename = require("node:path").resolve(
    "node_modules/react-native-webview/src/WebViewShared.tsx",
  );
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const opened = [],
    decisions = [],
    checked = [];
  const m = { exports: {} };
  const req = (name) =>
    name === "react-native"
      ? {
          Linking: {
            canOpenURL: async () => true,
            openURL: async (url) => opened.push(url),
          },
        }
      : name === "./WebView.styles"
        ? {}
        : require(name);
  new Function("require", "module", "exports", code)(req, m, m.exports);
  const handle = m.exports.createOnShouldStartLoadWithRequest(
    (allow) => decisions.push(allow),
    DOJAH_NAVIGATION_ORIGINS,
    (request) => {
      checked.push(request.url);
      return isDojahNavigationAllowed(request);
    },
  );
  const url =
    "https://liveness.dojah.services/active_liveness/embed?host=https%3A%2F%2Fidentity.dojah.io";
  handle({
    nativeEvent: {
      url,
      isTopFrame: false,
      mainDocumentURL: "https://identity.dojah.io/",
    },
  });
  handle({ nativeEvent: { url, isTopFrame: true } });
  await Promise.resolve();
  await Promise.resolve();
  // Both top-frame and child-frame liveness navigations are allowed since we
  // no longer constrain by frame position (over-constraining caused regressions).
  assert.deepEqual(decisions, [true, true]);
  assert.equal(checked.length, 2);
  assert.deepEqual(opened, []);
});

test("bridge is idempotent, preserves postMessage and strips identity payloads", () => {
  const { DOJAH_BRIDGE_SCRIPT } = require("./dojah.ts");
  const vm = require("node:vm");
  const sent = [],
    listeners = {};
  const original = () => {};
  const window = {
    postMessage: original,
    ReactNativeWebView: {
      postMessage: (value) => sent.push(JSON.parse(value)),
    },
    addEventListener: (name, fn) => {
      listeners[name] = fn;
    },
  };
  const document = {
    documentElement: {},
  };
  const context = {
    window,
    document,
  };
  vm.runInNewContext(DOJAH_BRIDGE_SCRIPT, context);
  vm.runInNewContext(DOJAH_BRIDGE_SCRIPT, context);
  // postMessage must NOT be replaced — that broke the liveness iframe handshake.
  assert.equal(window.postMessage, original);
  // Bridge is idempotent — double-injection produces no duplicate listeners.
  assert.equal(sent.length, 0);
  // Messages from other origins are ignored.
  listeners.message({ origin: "https://evil.test", data: { type: "success" } });
  assert.equal(sent.length, 0);
  // Dojah EasyOnboard event types are forwarded without identity payloads.
  listeners.message({
    origin: "https://identity.dojah.io",
    data: { type: "success", data: { bvn: "private" } },
  });
  assert.deepEqual(sent[0], { type: "success", fatal: false });
  // Alias: connect.account.success → success
  listeners.message({
    origin: "https://identity.dojah.io",
    data: {
      type: "connect.account.success",
      response: { referenceId: "private" },
    },
  });
  assert.deepEqual(sent[1], { type: "success", fatal: false });
  // Alias: connect.widget.close → close
  listeners.message({
    origin: "https://identity.dojah.io",
    data: { type: "connect.widget.close" },
  });
  assert.deepEqual(sent[2], { type: "close", fatal: false });
  // Liveness messages from liveness.dojah.services are NOT forwarded —
  // they are consumed by Dojah's own parent frame, not by this bridge.
  listeners.message({
    origin: "https://liveness.dojah.services",
    data: { type: "al-embed-complete", result: "Real" },
  });
  assert.equal(sent.length, 3);
});

test("Dojah widget URL only uses server-issued session values and a public staging key", () => {
  const url = new URL(
    dojahWidgetUrl(
      {
        widgetId: "widget",
        referenceId: "reference",
        email: "test@example.com",
        appId: "app",
      },
      "public-test-key",
    ),
  );
  assert.equal(url.origin, "https://identity.dojah.io");
  assert.equal(url.searchParams.get("widget_id"), "widget");
  assert.equal(url.searchParams.get("reference_id"), "reference");
  assert.equal(url.searchParams.get("public_key"), null);
  assert.equal(url.searchParams.get("app_id"), null);
  assert.equal(url.searchParams.get("email"), "test@example.com");
  assert.equal(isDojahWidgetUrl(url.toString()), true);
  assert.equal(isDojahWidgetUrl("https://example.com"), false);
  assert.equal(
    new URL(
      dojahWidgetUrl({
        widgetId: "widget",
        referenceId: "reference",
        email: "",
      }),
    ).origin,
    "https://identity.dojah.io",
  );
  assert.throws(
    () =>
      dojahWidgetUrl(
        {
          widgetId: "widget",
          referenceId: "reference",
          email: "",
          publicKey: "other-public-key",
        },
        "public-test-key",
      ),
    /temporarily unavailable/,
  );
});

test("Dojah widget navigation rejects alternate schemes, hosts, and URL credentials", () => {
  assert.equal(isDojahWidgetUrl("https://identity.dojah.io/verify"), true);
  assert.equal(isDojahWidgetUrl("http://identity.dojah.io/verify"), false);
  assert.equal(
    isDojahWidgetUrl("https://identity.dojah.io.evil.example/verify"),
    false,
  );
  assert.equal(
    isDojahWidgetUrl("https://user@identity.dojah.io/verify"),
    false,
  );
  assert.equal(isDojahWidgetUrl("javascript:alert(1)"), false);
});

test("Dojah success is a submission signal, not a dismiss or verified decision", () => {
  assert.deepEqual(decodeDojahWidgetMessage('{"type":"success"}'), {
    type: "success",
    fatal: false,
  });
  assert.deepEqual(decodeDojahWidgetMessage({ event: "widget-closed" }), {
    type: "close",
    fatal: false,
  });
  assert.deepEqual(
    decodeDojahWidgetMessage({ type: "error", data: { isFatal: true } }),
    { type: "error", fatal: true },
  );
  assert.deepEqual(decodeDojahWidgetMessage({ type: "error" }), {
    type: "error",
    fatal: false,
  });
  assert.deepEqual(decodeDojahWidgetMessage("{invalid"), {
    type: "other",
    fatal: false,
  });
});

test("Dojah widget success waits for backend confirmation; its follow-up close is ignored once", () => {
  const calls = [];
  const callbacks = {
    onSubmitted: () => calls.push("submitted"),
    onClose: () => calls.push("close"),
    onError: () => calls.push("fatal-error"),
  };
  const dispatch = createDojahWidgetMessageDispatcher(callbacks);
  dispatch({ type: "success" });
  dispatch({ type: "error" });
  assert.deepEqual(calls, ["submitted"]);
  assert.equal(dispatch({ type: "close" }).ignoredAfterSuccess, true);
  assert.deepEqual(calls, ["submitted"]);
  dispatch({ type: "error", fatal: true });
  assert.deepEqual(calls, ["submitted", "fatal-error"]);
  dispatch({ type: "close" });
  assert.deepEqual(calls, ["submitted", "fatal-error", "close"]);
});
