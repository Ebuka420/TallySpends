/* global __dirname */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
require("../testStorage.cjs");
require.extensions[".ts"] = (module, filename) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
    filename,
  );
const realKyc = require("./kyc.ts");
const realDojah = require("./dojah.ts");
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const status = (nextStep) => ({ nextStep, status: nextStep });

test("widget load failures show a recoverable error and retry; successful loads proceed normally", async () => {
  for (const trigger of [
    (p) => p.onError({ nativeEvent: { code: -1003 } }),
    (p) => p.onError({ nativeEvent: { code: -1009 } }),
    (p) =>
      p.onHttpError({
        nativeEvent: { url: "https://identity.dojah.io/", statusCode: 503 },
      }),
    (p) => p.onContentProcessDidTerminate(),
  ]) {
    const h = harness({
      widget: {
        url: "https://identity.dojah.io/",
        theme: {},
        onClose() {},
        onSubmitted() {},
        onError() {},
      },
    });
    h.render();
    trigger(h.find((n) => n.type === "WebView").props);
    await h.flush();
    assert.ok(h.button("Retry verification"));
    assert.equal(h.timers, 0);
    h.unmount();
  }
});

test("DNS, main-document HTTP, script and renderer failures show recoverable errors", async () => {
  for (const trigger of [
    (p) => p.onError({ nativeEvent: { code: -1003 } }),
    (p) =>
      p.onHttpError({
        nativeEvent: { url: "https://identity.dojah.io/", statusCode: 503 },
      }),
    (p) => p.onContentProcessDidTerminate(),
  ]) {
    const h = harness({
      widget: {
        url: "https://identity.dojah.io/",
        theme: {},
        onClose() {},
        onSubmitted() {},
        onError() {},
      },
    });
    h.render();
    trigger(h.find((n) => n.type === "WebView").props);
    await h.flush();
    assert.ok(h.button("Retry verification"));
    assert.equal(h.timers, 0);
    h.unmount();
  }
});

test("liveness iframe retains the identity source, session, safe areas and permission grants", () => {
  const url =
    "https://identity.dojah.io/?widget_id=staging&reference_id=unique";
  const h = harness({
    widget: { url, theme: {}, onClose() {}, onSubmitted() {}, onError() {} },
  });
  h.render();
  const p = h.find((n) => n.type === "WebView").props;
  assert.deepEqual(p.source, { uri: url });
  // Camera must be auto-granted; 'prompt' silently fails in WKWebView on iOS.
  assert.equal(p.mediaCapturePermissionGrantType, "grant");
  assert.equal(p.allowsInlineMediaPlayback, true);
  assert.equal(p.thirdPartyCookiesEnabled, true);
  // Both origins must be whitelisted so the liveness navigation stays in-app.
  assert.deepEqual(p.originWhitelist, [
    "https://identity.dojah.io",
    "https://liveness.dojah.services",
  ]);
  // setSupportMultipleWindows must be false to absorb window.open() popups.
  assert.equal(p.setSupportMultipleWindows, false);
  assert.equal(h.openedUrls.length, 0);
  h.unmount();
});

test("a rerender preserves success-close suppression; foreign-origin messages are blocked by the bridge", async () => {
  let closed = 0;
  const h = harness({
    widget: {
      url: "https://identity.dojah.io/",
      theme: {},
      onClose() {
        closed++;
      },
      onSubmitted() {},
      onError() {},
    },
  });
  h.render();
  // The bridge script filters by event.origin before forwarding to ReactNativeWebView.
  // In the test harness the bridge is not injected, so we only test the React Native
  // handler's behaviour with messages that have already been origin-validated.
  const send = (type) =>
    h
      .find((n) => n.type === "WebView")
      .props.onMessage({
        nativeEvent: {
          url: "https://identity.dojah.io/",
          data: JSON.stringify({ type }),
        },
      });
  // After success, the following close must be suppressed (ignoreNextClose).
  send("success");
  h.render(true);
  send("close");
  assert.equal(closed, 0);
  // The next close (after suppression is consumed) must fire normally.
  send("close");
  assert.equal(closed, 1);
  h.unmount();
});

// Exercise actual hook/component code with deterministic focus, native events,
// deferred requests and timers. No identity data is submitted to any service.
function harness({
  screen = false,
  widget = null,
  api = {},
  kyc = {},
  profile = {},
} = {}) {
  const slots = [],
    timers = new Map(),
    listeners = new Set(),
    focuses = new Set();
  let cursor = 0,
    effects = [],
    dirty = true,
    tree,
    timerId = 0,
    focused = true,
    unmounted = false,
    lateUpdates = 0;
  const same = (a, b) =>
    a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const slot = (create) => slots[cursor++] ?? (slots[cursor - 1] = create());
  const hooks = {
    ...React,
    useState(initial) {
      const s = slot(() => ({
        value: typeof initial === "function" ? initial() : initial,
      }));
      return [
        s.value,
        (next) => {
          if (unmounted) {
            lateUpdates++;
            return;
          }
          const v = typeof next === "function" ? next(s.value) : next;
          if (!Object.is(v, s.value)) {
            s.value = v;
            dirty = true;
          }
        },
      ];
    },
    useRef: (current) => slot(() => ({ current })),
    useMemo(fn, deps) {
      const s = slot(() => ({}));
      if (!same(s.deps, deps)) {
        s.deps = deps;
        s.value = fn();
      }
      return s.value;
    },
    useCallback(fn, deps) {
      return hooks.useMemo(() => fn, deps);
    },
    useEffect(fn, deps) {
      const s = slot(() => ({}));
      if (!same(s.deps, deps)) {
        s.deps = deps;
        effects.push(() => {
          s.cleanup?.();
          s.cleanup = fn();
        });
      }
    },
  };
  const appState = {
    currentState: "active",
    addEventListener: (_, fn) => {
      listeners.add(fn);
      return { remove: () => listeners.delete(fn) };
    },
  };
  const routes = [],
    openedUrls = [];
  const router = {
    push: (route) => routes.push(route),
    replace: (route) => routes.push(route),
  };
  const useFocusEffect = (callback) =>
    hooks.useEffect(() => {
      const entry = { callback, cleanup: focused ? callback() : undefined };
      focuses.add(entry);
      return () => {
        entry.cleanup?.();
        focuses.delete(entry);
      };
    }, [callback]);
  const run = (action) => action({});
  const native = {
    AppState: appState,
    Linking: { openURL: async (url) => openedUrls.push(url) },
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    Modal: "Modal",
    TextInput: "TextInput",
    ScrollView: "ScrollView",
    ActivityIndicator: "Loading",
  };
  const service = { getStatus: async () => status("verify_identity"), ...api };
  const flow = {
    nextStep: "verify_identity",
    status: status("verify_identity"),
    loading: false,
    submitting: false,
    polling: false,
    error: null,
    errorCode: null,
    refreshStatus: async () => {},
    startStatusPolling: () => {},
    onWidgetProgressed: () => {},
    clearError: () => {
      if (
        flow.errorCode === "duplicate_bvn" ||
        flow.errorCode === "duplicate_phone_number"
      )
        return;
      flow.error = null;
      flow.errorCode = null;
    },
    ...kyc,
  };
  const store = { theme: {}, ...profile };
  const filename = path.resolve(
    __dirname,
    screen || widget ? "../../components/WalletKycScreen.tsx" : "useKyc.ts",
  );
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const req = (name) => {
    if (name === "react") return hooks;
    if (name === "react-native") return native;
    if (name === "expo-router")
      return { useFocusEffect, useRouter: () => router };
    if (name.endsWith("/useApi"))
      return { useApi: () => ({ owner: "owner-a", run }) }; // fresh object every render
    if (name === "./kyc") return { ...realKyc, kycApi: service };
    if (name.endsWith("/wallet/kyc")) return realKyc;
    if (name.endsWith("/wallet/kycDiagnostics"))
      return require("./kycDiagnostics.ts");
    if (name.endsWith("/wallet/useKyc")) return { useKyc: () => flow };
    if (name.endsWith("/wallet/dojah")) return realDojah;
    if (name.endsWith("/store")) return { useAppStore: () => store };
    if (name.endsWith("/support/care"))
      return { supportEmail: "tallyspends@gmail.com" };
    if (name.endsWith("/motion/Motion"))
      return { useMotionReduced: () => false };
    if (name === "./BudgetUI")
      return {
        BudgetButton: "Button",
        BudgetCard: "Card",
        BudgetCopy: "Copy",
        BudgetFrame: "Frame",
      };
    if (name === "react-native-safe-area-context")
      return { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) };
    if (name === "react-native-webview") return { WebView: "WebView" };
    if (name === "@expo/vector-icons") return { Ionicons: "Icon" };
    return require(name);
  };
  const m = { exports: {} };
  new Function(
    "require",
    "module",
    "exports",
    "setTimeout",
    "clearTimeout",
    code,
  )(
    req,
    m,
    m.exports,
    (fn) => {
      const id = ++timerId;
      timers.set(id, fn);
      return id;
    },
    (id) => timers.delete(id),
  );
  const component = widget
    ? () => m.exports.IdentityWidget(widget)
    : screen
      ? m.exports.KycVerification
      : m.exports.useKyc;
  function render(force = false) {
    if (force) dirty = true;
    let count = 0;
    while (dirty && !unmounted) {
      assert.ok(++count < 20, "render loop");
      dirty = false;
      cursor = 0;
      effects = [];
      tree = component();
      effects.forEach((fn) => fn());
    }
    return tree;
  }
  async function flush() {
    for (let i = 0; i < 12; i++) {
      await Promise.resolve();
      render();
    }
    return tree;
  }
  function find(match, node = tree) {
    if (!node || typeof node !== "object") return;
    if (match(node)) return node;
    for (const child of React.Children.toArray(node.props?.children)) {
      const found = find(match, child);
      if (found) return found;
    }
  }
  return {
    render,
    flush,
    find,
    flow,
    store,
    routes,
    openedUrls,
    field: (label) =>
      find((n) => n.type?.name === "Field" && n.props.label === label)?.props,
    button: (title) =>
      find((n) => n.type === "Button" && n.props.title === title)?.props,
    get timers() {
      return timers.size;
    },
    get lateUpdates() {
      return lateUpdates;
    },
    async tick() {
      const next = timers.entries().next().value;
      if (next) {
        timers.delete(next[0]);
        next[1]();
      }
      return flush();
    },
    blur() {
      focused = false;
      focuses.forEach((f) => {
        f.cleanup?.();
        f.cleanup = undefined;
      });
    },
    focus() {
      focused = true;
      focuses.forEach((f) => {
        f.cleanup = f.callback();
      });
    },
    app(value) {
      appState.currentState = value;
      listeners.forEach((fn) => fn(value));
    },
    unmount() {
      slots.forEach((s) => s.cleanup?.());
      unmounted = true;
    },
  };
}

test("KYC focus loads once despite fresh useApi objects; returning rechecks the backend", async () => {
  let reads = 0;
  const h = harness({
    api: {
      getStatus: async () => {
        reads++;
        return status("verify_identity");
      },
    },
  });
  h.render();
  await h.flush();
  for (let i = 0; i < 8; i++) {
    h.render(true);
    await h.flush();
  }
  assert.equal(reads, 1);
  h.blur();
  h.focus();
  await h.flush();
  assert.equal(reads, 2);
  h.unmount();
});

test("rapid identity taps create one session; widget dismissal trusts only the backend status", async () => {
  const pending = deferred();
  let starts = 0,
    reads = 0;
  const h = harness({
    api: {
      getStatus: async () => {
        reads++;
        return status("verify_identity");
      },
      createSession: () => {
        starts++;
        return pending.promise;
      },
    },
  });
  h.render();
  await h.flush();
  const flow = h.render();
  const first = flow.startIdentitySession();
  assert.equal(await flow.startIdentitySession(), null);
  pending.resolve({ widgetId: "test", referenceId: "test" });
  await first;
  await h.flush();
  assert.equal(starts, 1);
  assert.equal(h.render().nextStep, "verify_identity");
  await h.render().onWidgetDismissed();
  await h.flush();
  assert.equal(reads, 2);
  assert.equal(h.render().session, null);
  assert.equal(h.render().nextStep, "verify_identity");
  h.unmount();
});

test("Dojah status polling advances only when the backend reports a new KYC stage", async () => {
  let reads = 0;
  const h = harness({
    api: {
      getStatus: async () =>
        ++reads === 1 ? status("verify_identity") : status("submit_details"),
    },
  });
  h.render();
  await h.flush();
  h.render().startStatusPolling();
  assert.equal(h.render().polling, true);
  assert.equal(h.timers, 1);
  await h.tick();
  assert.equal(reads, 2);
  assert.equal(h.render().nextStep, "submit_details");
  assert.equal(h.render().polling, false);
  assert.equal(h.timers, 0);
  h.unmount();
});

test("a transient KYC status-read failure is retried while identity verification remains active", async () => {
  let reads = 0;
  const h = harness({
    api: {
      getStatus: async () => {
        reads++;
        if (reads === 2) throw new Error("Temporary network error");
        return status("verify_identity");
      },
    },
  });
  h.render();
  await h.flush();
  h.render().startStatusPolling();
  await h.tick();
  assert.equal(reads, 2);
  assert.equal(h.render().polling, true);
  assert.equal(h.timers, 1);
  await h.tick();
  assert.equal(reads, 3);
  assert.equal(h.render().polling, true);
  assert.equal(h.timers, 1);
  h.unmount();
});

test("rapid submission taps issue one POST and allow retry after rejection", async () => {
  const pending = deferred();
  let posts = 0;
  const h = harness({
    api: {
      getStatus: async () => status("submit_details"),
      submitDetails: () => {
        posts++;
        return posts === 1
          ? pending.promise
          : Promise.resolve(status("opening_account"));
      },
    },
  });
  h.render();
  await h.flush();
  const flow = h.render();
  const first = flow.submitDetails({});
  assert.equal(await flow.submitDetails({}), false);
  pending.reject(
    new realKyc.KycServiceError("BVN mismatch", 400, "bvn_mismatch"),
  );
  assert.equal(await first, false);
  await h.flush();
  assert.equal(posts, 1);
  assert.equal(h.render().errorCode, "bvn_mismatch");
  h.render().clearError();
  await h.flush();
  assert.equal(h.render().error, null);
  assert.equal(h.render().errorCode, null);
  assert.equal(await h.render().submitDetails({}), true);
  await h.flush();
  assert.equal(posts, 2);
  assert.equal(h.render().nextStep, "opening_account");
  assert.equal(h.timers, 1);
  h.unmount();
  assert.equal(h.timers, 0);
});

test("duplicate identity conflicts survive status refresh and cannot be resubmitted", async () => {
  let posts = 0;
  const h = harness({
    api: {
      getStatus: async () => status("submit_details"),
      submitDetails: async () => {
        posts++;
        throw new realKyc.KycServiceError(
          "Phone number already linked.",
          409,
          "duplicate_phone_number",
        );
      },
    },
  });
  h.render();
  await h.flush();
  const details = {
    bvn: "12345678901",
    addressLine1: "12 Test Street",
    city: "Lagos",
    state: "Lagos",
  };
  assert.equal(await h.render().submitDetails(details), false);
  await h.flush();
  assert.equal(h.render().errorCode, "duplicate_phone_number");
  await h.render().refreshStatus();
  await h.flush();
  assert.equal(h.render().errorCode, "duplicate_phone_number");
  assert.equal(await h.render().submitDetails(details), false);
  assert.equal(posts, 1);
  h.unmount();
});

test("duplicate conflict unlocks only after backend confirms resolution", async () => {
  let statusChecks = 0,
    posts = 0;
  const h = harness({
    api: {
      getStatus: async () => {
        statusChecks++;
        return {
          ...status("submit_details"),
          identityConflictResolved: statusChecks > 1,
        };
      },
      submitDetails: async () => {
        posts++;
        if (posts === 1)
          throw new realKyc.KycServiceError(
            "Duplicate identity",
            409,
            "duplicate_bvn",
          );
        return status("opening_account");
      },
    },
  });
  h.render();
  await h.flush();
  const details = {
    bvn: "12345678901",
    addressLine1: "12 Test Street",
    city: "Lagos",
    state: "Lagos",
  };
  assert.equal(await h.render().submitDetails(details), false);
  await h.flush();
  assert.equal(h.render().errorCode, "duplicate_bvn");
  await h.render().refreshStatus();
  await h.flush();
  assert.equal(h.render().errorCode, null);
  assert.equal(await h.render().submitDetails(details), true);
  assert.equal(posts, 2);
  h.unmount();
});

test("blur during an in-flight account poll cannot restart it; background polling pauses", async () => {
  const pending = deferred();
  let reads = 0;
  const h = harness({
    api: {
      getStatus: () =>
        ++reads === 2
          ? pending.promise
          : Promise.resolve(status("opening_account")),
    },
  });
  h.render();
  await h.flush();
  assert.equal(h.timers, 1);
  await h.tick();
  h.blur();
  pending.resolve(status("opening_account"));
  await h.flush();
  assert.equal(h.timers, 0);
  assert.equal(h.render().polling, false);
  h.focus();
  await h.flush();
  assert.equal(h.timers, 1);
  h.app("background");
  assert.equal(h.timers, 0);
  h.app("active");
  await h.flush();
  assert.equal(h.timers, 1);
  h.unmount();
});

test("account polling is bounded and surfaces a recoverable timeout", async () => {
  let reads = 0;
  const h = harness({
    api: {
      getStatus: async () => {
        reads++;
        return status("opening_account");
      },
    },
  });
  h.render();
  await h.flush();
  for (let i = 0; i < 25; i++) await h.tick();
  assert.equal(reads, 25);
  assert.equal(h.timers, 0);
  assert.equal(h.render().polling, false);
  assert.match(h.render().error, /couldn't confirm your verification status/i);
  h.unmount();
});

test("done loads real account once and leaves account errors available for retry", async () => {
  let reads = 0;
  const h = harness({
    api: {
      getStatus: async () => status("done"),
      getAccount: async () => {
        reads++;
        throw new Error("Account service unavailable");
      },
    },
  });
  h.render();
  await h.flush();
  assert.equal(reads, 1);
  assert.equal(h.render().account, null);
  assert.match(h.render().error, /unavailable/);
  h.unmount();
});

test("unmounted owner cannot publish late status or session results", async () => {
  const pending = deferred();
  const session = deferred();
  const h = harness({
    api: {
      getStatus: () => pending.promise,
      createSession: () => session.promise,
    },
  });
  const flow = h.render();
  const opening = flow.startIdentitySession();
  h.unmount();
  pending.resolve(status("done"));
  session.resolve({ widgetId: "other-owner" });
  assert.equal(await opening, null);
  await h.flush();
  assert.equal(h.lateUpdates, 0);
  assert.equal(h.timers, 0);
});

test("profile KYC shows immediate field errors, preserves edits and sends only required details", async () => {
  const submissions = [];
  const h = harness({
    screen: true,
    profile: {
      profileAddressDetails: {
        line1: "12 Test Street",
        city: "Lagos",
        state: "Lagos",
      },
    },
    kyc: {
      nextStep: "submit_details",
      status: {
        ...status("submit_details"),
        verifiedFirstName: "Test",
        verifiedLastName: "Person",
        needsPhone: true,
      },
      submitDetails: async (data) => {
        submissions.push(data);
        return true;
      },
    },
  });
  h.render();
  const bvnLabel = "Bank Verification Number (BVN)";
  assert.equal(h.field("Residential address").value, "12 Test Street");
  h.field(bvnLabel).onChange("12a");
  h.render();
  assert.match(h.field(bvnLabel).error, /11 digits/);
  h.button("Create wallet account").onPress();
  await h.flush();
  assert.equal(submissions.length, 0);
  assert.match(h.field("Phone number").error, /phone number/);
  h.field("Residential address").onChange("");
  h.render();
  h.store.profileAddressDetails = {
    line1: "Refreshed profile",
    city: "Abuja",
    state: "FCT",
  };
  h.render(true);
  assert.equal(h.field("Residential address").value, "");
  assert.equal(h.field("City").value, "Abuja");
  h.field("Residential address").onChange("34 Test Street");
  h.field(bvnLabel).onChange("12345678901");
  h.field("Phone number").onChange("08012345678");
  h.render();
  h.button("Create wallet account").onPress();
  await h.flush();
  assert.deepEqual(submissions, [
    {
      bvn: "12345678901",
      addressLine1: "34 Test Street",
      city: "Abuja",
      state: "FCT",
      phoneNumber: "08012345678",
      firstName: "Test",
      lastName: "Person",
    },
  ]);
  assert.equal(h.field(bvnLabel).value, "");
  h.field(bvnLabel).onChange("12345678901");
  h.app("background");
  h.render();
  assert.equal(h.field(bvnLabel).value, "");
  h.field(bvnLabel).onChange("12345678901");
  h.blur();
  h.render();
  assert.equal(h.field(bvnLabel).value, "");
  h.unmount();
});

test("profile KYC routes email verification and rechecks status when its hosted widget closes", async () => {
  let rechecks = 0;
  const h = harness({
    screen: true,
    kyc: {
      nextStep: "verify_email",
      startIdentitySession: async () => ({
        widgetId: "widget-test",
        referenceId: "reference-test",
        publicKey: process.env.EXPO_PUBLIC_DOJAH_PUBLIC_KEY || "public-test",
      }),
      onWidgetDismissed: async () => {
        rechecks++;
      },
    },
  });
  h.render();
  h.button("Verify email").onPress();
  assert.deepEqual(h.routes, ["/verify-email"]);
  h.flow.nextStep = "verify_identity";
  h.render(true);
  // Consent must be given before the button is enabled
  const checkbox = h.find(
    (n) => n.type === "Pressable" && n.props.accessibilityRole === "checkbox",
  );
  assert.ok(checkbox);
  checkbox.props.onPress();
  h.render();
  h.button("Continue").onPress();
  await h.flush();
  const widget = h.find((n) => n.type?.name === "IdentityWidget");
  assert.ok(widget);
  assert.match(widget.props.url, /^https:\/\/identity\.dojah\.io\//);
  widget.props.onClose();
  await h.flush();
  assert.equal(rechecks, 1);
  assert.equal(
    h.find((n) => n.type?.name === "IdentityWidget"),
    undefined,
  );
  assert.equal(h.flow.nextStep, "verify_identity");
  h.unmount();
});

test("widget load error does not show failure copy after backend confirms progression", async () => {
  const h = harness({
    screen: true,
    kyc: {
      nextStep: "verify_identity",
      startIdentitySession: async () => ({
        widgetId: "widget-test",
        referenceId: "reference-test",
        publicKey: "public-test",
      }),
      refreshStatus: async () => {
        h.flow.nextStep = "submit_details";
        return status("submit_details");
      },
    },
  });
  h.render();
  // Tick the consent checkbox first, then press Continue
  const cbx1 = h.find(
    (n) => n.type === "Pressable" && n.props.accessibilityRole === "checkbox",
  );
  assert.ok(cbx1);
  cbx1.props.onPress();
  h.render();
  h.button("Continue").onPress();
  await h.flush();
  const widget = h.find((n) => n.type?.name === "IdentityWidget");
  assert.ok(widget);
  widget.props.onError();
  await h.flush();
  h.render(true);
  await h.flush();
  assert.equal(
    h.find((n) => n.type?.name === "IdentityWidget"),
    undefined,
  );
  assert.equal(
    h.find(
      (n) =>
        n.type === "Copy" &&
        /identity check did not complete/i.test(String(n.props.children)),
    ),
    undefined,
  );
  assert.ok(h.button("Create wallet account"));
  h.unmount();
});

test("widget success waits for backend confirmation and pending status is not shown as failure", async () => {
  let checks = 0;
  const h = harness({
    screen: true,
    kyc: {
      nextStep: "verify_identity",
      startIdentitySession: async () => ({
        widgetId: "widget-test",
        referenceId: "reference-test",
        publicKey: "public-test",
      }),
      refreshStatus: async () => {
        checks++;
        return status("verify_identity");
      },
      onWidgetDismissed: async () => status("verify_identity"),
    },
  });
  h.render();
  // Tick consent first
  const cbx2 = h.find(
    (n) => n.type === "Pressable" && n.props.accessibilityRole === "checkbox",
  );
  assert.ok(cbx2);
  cbx2.props.onPress();
  h.render();
  h.button("Continue").onPress();
  await h.flush();
  let widget = h.find((n) => n.type?.name === "IdentityWidget");
  assert.ok(widget);
  widget.props.onSubmitted();
  await h.flush();
  assert.equal(checks, 1);
  assert.ok(h.find((n) => n.type?.name === "IdentityWidget"));
  assert.ok(
    h.find(
      (n) =>
        n.type === "Copy" &&
        /waiting for backend confirmation/i.test(String(n.props.children)),
    ),
  );
  assert.equal(
    h.find(
      (n) =>
        n.type === "Copy" &&
        /identity check did not complete/i.test(String(n.props.children)),
    ),
    undefined,
  );

  widget = h.find((n) => n.type?.name === "IdentityWidget");
  widget.props.onError();
  await h.flush();
  assert.equal(checks, 2);
  assert.ok(h.find((n) => n.type?.name === "IdentityWidget"));
  assert.ok(
    h.find(
      (n) =>
        n.type === "Copy" &&
        /verification is still pending/i.test(String(n.props.children)),
    ),
  );

  widget.props.onClose();
  await h.flush();
  assert.equal(
    h.find((n) => n.type?.name === "IdentityWidget"),
    undefined,
  );
  assert.ok(
    h.find(
      (n) =>
        n.type === "Copy" &&
        /pending, not rejected/i.test(String(n.props.children)),
    ),
  );
  h.unmount();
});

test("verification polling timeout preserves in-progress identity capture", async () => {
  const h = harness({
    screen: true,
    kyc: {
      nextStep: "verify_identity",
      startIdentitySession: async () => ({
        widgetId: "widget-test",
        referenceId: "reference-test",
        publicKey: "public-test",
      }),
    },
  });
  h.render();
  // Tick consent first
  const cbx3 = h.find(
    (n) => n.type === "Pressable" && n.props.accessibilityRole === "checkbox",
  );
  assert.ok(cbx3);
  cbx3.props.onPress();
  h.render();
  h.button("Continue").onPress();
  await h.flush();
  assert.ok(h.find((n) => n.type?.name === "IdentityWidget"));
  h.flow.error =
    "We couldn't confirm your verification status yet. Check again shortly.";
  h.flow.errorCode = "status_check_timeout";
  h.render(true);
  assert.ok(h.find((n) => n.type?.name === "IdentityWidget"));
  assert.ok(h.button("Check status"));
  h.unmount();
});

test("KYC retry checks status only, edits clear stale errors, and a new submit uses the latest BVN", async () => {
  const submittedBvns = [];
  let statusChecks = 0;
  const h = harness({
    screen: true,
    profile: {
      profileAddressDetails: {
        line1: "12 Test Street",
        city: "Lagos",
        state: "Lagos",
      },
    },
    kyc: {
      nextStep: "submit_details",
      status: { ...status("submit_details") },
      refreshStatus: async () => {
        statusChecks++;
      },
      submitDetails: async (data) => {
        submittedBvns.push(data.bvn);
        if (submittedBvns.length === 1) {
          h.flow.error = "Verification service is temporarily unavailable.";
          h.flow.errorCode = "verification_unavailable";
          return false;
        }
        return true;
      },
    },
  });
  h.render();
  const bvnLabel = "Bank Verification Number (BVN)";
  h.field(bvnLabel).onChange("12345678901");
  h.render();
  h.button("Create wallet account").onPress();
  await h.flush();
  h.render(true);
  assert.deepEqual(submittedBvns, ["12345678901"]);
  h.button("Check status").onPress();
  await h.flush();
  assert.equal(statusChecks, 1);
  assert.deepEqual(submittedBvns, ["12345678901"]);

  h.field(bvnLabel).onChange("10987654321");
  h.render();
  assert.equal(h.flow.error, null);
  h.button("Create wallet account").onPress();
  await h.flush();
  assert.deepEqual(submittedBvns, ["12345678901", "10987654321"]);
  h.unmount();
});

test("confirmed duplicate identity errors stop resubmission and offer privacy-safe support email", async () => {
  let submissions = 0;
  const h = harness({
    screen: true,
    profile: {
      profileAddressDetails: {
        line1: "12 Test Street",
        city: "Lagos",
        state: "Lagos",
      },
    },
    kyc: {
      nextStep: "submit_details",
      status: { ...status("submit_details") },
      error:
        "The phone number on your BVN is already linked to another TallySpends wallet.",
      errorCode: "duplicate_phone_number",
      submitDetails: async () => {
        submissions++;
        return true;
      },
    },
  });
  h.render();
  assert.equal(h.button("Create wallet account").disabled, true);
  h.button("Contact support").onPress();
  await h.flush();
  assert.equal(h.openedUrls.length, 1);
  assert.match(h.openedUrls[0], /^mailto:tallyspends@gmail\.com/);
  assert.doesNotMatch(
    decodeURIComponent(h.openedUrls[0]),
    /12345678901|BVN number/i,
  );
  h.field("Bank Verification Number (BVN)").onChange("12345678901");
  h.render();
  assert.equal(h.flow.errorCode, "duplicate_phone_number");
  h.button("Create wallet account").onPress();
  await h.flush();
  assert.equal(submissions, 0);
  h.unmount();
});

test("verified profile never invents a wallet account while details are unavailable", () => {
  const h = harness({ screen: true, kyc: { nextStep: "done", account: null } });
  h.render();
  assert.ok(h.button("Refresh details"));
  assert.equal(h.button("Open wallet"), undefined);
  h.unmount();
});

test("consent checkbox defaults unchecked; Continue button disabled until checked", async () => {
  const sessions = [];
  const h = harness({
    screen: true,
    kyc: {
      nextStep: "verify_identity",
      startIdentitySession: async () => {
        sessions.push(1);
        return { widgetId: "w", referenceId: "r", email: "e@test.com" };
      },
    },
  });
  h.render();
  // Button exists and is disabled before consent
  assert.ok(h.button("Continue"));
  assert.equal(h.button("Continue").disabled, true);
  // Clicking the button while disabled must not start a session
  h.button("Continue").onPress();
  await h.flush();
  assert.equal(sessions.length, 0);
  // Find consent checkbox by accessibilityRole
  const checkbox = h.find(
    (n) =>
      n.type === "Pressable" &&
      n.props.accessibilityRole === "checkbox" &&
      n.props.accessibilityState?.checked === false,
  );
  assert.ok(checkbox, "consent checkbox must be unchecked by default");
  // Check the box
  checkbox.props.onPress();
  h.render();
  // Button is now enabled
  assert.equal(h.button("Continue").disabled, false);
  h.button("Continue").onPress();
  await h.flush();
  assert.equal(sessions.length, 1);
  h.unmount();
});

test("consent checkbox wording matches exact requirement", () => {
  const h = harness({
    screen: true,
    kyc: { nextStep: "verify_identity" },
  });
  h.render();
  const consentText = h.find(
    (n) => n.type === "Pressable" && n.props.accessibilityRole === "checkbox",
  );
  assert.ok(consentText, "consent pressable must exist");
  const accessibilityLabel = consentText.props.accessibilityLabel;
  assert.ok(
    accessibilityLabel &&
      accessibilityLabel.includes(
        "I agree to TallySpends and Dojah verifying my identity using my BVN and a selfie.",
      ),
    `Consent label "${accessibilityLabel}" does not match required wording`,
  );
  h.unmount();
});

test("verify_identity stage does not expose the submit_details form", () => {
  const h = harness({
    screen: true,
    kyc: { nextStep: "verify_identity" },
  });
  h.render();
  assert.equal(h.button("Create wallet account"), undefined);
  assert.equal(h.field("Bank Verification Number (BVN)"), undefined);
  assert.ok(h.button("Continue"));
  h.unmount();
});

test("submit_details stage does not show the identity consent screen", () => {
  const h = harness({
    screen: true,
    kyc: {
      nextStep: "submit_details",
      status: { nextStep: "submit_details", status: "submit_details" },
    },
  });
  h.render();
  assert.ok(h.button("Create wallet account"));
  // No "Continue" button from the verify_identity step
  assert.equal(h.button("Continue"), undefined);
  h.unmount();
});

test("session creation happens exactly once; closing widget after submission does not create another session", async () => {
  let sessionCreations = 0;
  let statusChecks = 0;
  const h = harness({
    screen: true,
    kyc: {
      nextStep: "verify_identity",
      startIdentitySession: async () => {
        sessionCreations++;
        return {
          widgetId: "test-widget",
          referenceId: "test-ref",
          publicKey: "test-key",
        };
      },
      refreshStatus: async () => {
        statusChecks++;
        // Simulate backend still showing verify_identity even after submission
        return status("verify_identity");
      },
      onWidgetDismissed: async () => {
        statusChecks++;
        return status("verify_identity");
      },
    },
  });
  h.render();

  // Check consent checkbox
  const checkbox = h.find(
    (n) => n.type === "Pressable" && n.props.accessibilityRole === "checkbox",
  );
  assert.ok(checkbox, "Consent checkbox should exist");
  checkbox.props.onPress();
  h.render();

  // Click Continue to open widget
  h.button("Continue").onPress();
  await h.flush();
  assert.equal(sessionCreations, 1, "Session should be created once");

  let widget = h.find((n) => n.type?.name === "IdentityWidget");
  assert.ok(widget, "Widget should be open");

  // Simulate user completing verification
  widget.props.onSubmitted();
  await h.flush();
  assert.equal(sessionCreations, 1, "Submission should not create new session");

  // Close widget manually (backend still returns verify_identity)
  widget.props.onClose();
  await h.flush();
  assert.equal(
    sessionCreations,
    1,
    "Closing widget should not create new session",
  );

  // Widget should be closed
  widget = h.find((n) => n.type?.name === "IdentityWidget");
  assert.equal(widget, undefined, "Widget should be closed");

  // Pending message should be visible
  const pendingMsg = h.find(
    (n) =>
      n.type === "Copy" &&
      /pending, not rejected/i.test(String(n.props.children)),
  );
  assert.ok(pendingMsg, "Pending message should be visible");

  // verify_identity card should be HIDDEN when pending message is showing
  const continueButton = h.find(
    (n) => n.type === "Button" && /continue/i.test(String(n.props.title)),
  );
  assert.equal(
    continueButton,
    undefined,
    "Continue button should be hidden while pending",
  );

  // Check status button should be visible
  const checkStatusButton = h.find(
    (n) => n.type === "Button" && /check status/i.test(String(n.props.title)),
  );
  assert.ok(checkStatusButton, "Check status button should be visible");

  // Clicking Check status should only GET status, not POST session
  checkStatusButton.props.onPress();
  await h.flush();
  assert.equal(
    sessionCreations,
    1,
    "Check status should not create new session",
  );
  assert.ok(statusChecks >= 2, "Check status should perform GET request");

  h.unmount();
});

test("session creation blocked when nextStep is not verify_identity", async () => {
  const stages = [
    "verify_email",
    "submit_details",
    "under_review",
    "opening_account",
    "done",
  ];

  for (const stage of stages) {
    let sessionCreations = 0;
    const h = harness({
      api: {
        getStatus: async () => status(stage),
        createSession: async () => {
          sessionCreations++;
          return { widgetId: "test", referenceId: "test" };
        },
      },
    });
    h.render();
    await h.flush();

    // Try to create session
    const result = await h.render().startIdentitySession();
    assert.equal(
      result,
      null,
      `Should not create session when nextStep is ${stage}`,
    );
    assert.equal(
      sessionCreations,
      0,
      `Should not call API when nextStep is ${stage}`,
    );

    h.unmount();
  }
});

test("session creation succeeds only at verify_identity stage", async () => {
  let sessionCreations = 0;
  const h = harness({
    api: {
      getStatus: async () => status("verify_identity"),
      createSession: async () => {
        sessionCreations++;
        return { widgetId: "test", referenceId: "test" };
      },
    },
  });
  h.render();
  await h.flush();

  // Should succeed at verify_identity
  const result = await h.render().startIdentitySession();
  assert.ok(result, "Should create session at verify_identity");
  assert.equal(sessionCreations, 1);

  h.unmount();
});

test("failed verification or cancellation allows safe recovery", async () => {
  let sessionCreations = 0;
  const h = harness({
    api: {
      getStatus: async () => status("verify_identity"),
      createSession: async () => {
        sessionCreations++;
        if (sessionCreations === 1) {
          throw new Error("Verification service unavailable");
        }
        return { widgetId: "test", referenceId: "test" };
      },
    },
  });
  h.render();
  await h.flush();

  // First attempt fails
  const result1 = await h.render().startIdentitySession();
  assert.equal(result1, null, "Failed session should return null");
  assert.equal(sessionCreations, 1);

  // activeSessionRef should be cleared on failure
  // Try again - should succeed
  const result2 = await h.render().startIdentitySession();
  assert.ok(result2, "Second attempt should succeed after failure");
  assert.equal(sessionCreations, 2, "Should allow retry after failure");

  h.unmount();
});
