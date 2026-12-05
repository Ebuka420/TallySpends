import type { KycSessionResponse } from "./kyc";

/**
 * identity.dojah.io serves the hosted EasyOnboard flow (the page loaded in the
 * WebView). widget.dojah.io is the Connect JavaScript CDN — its root returns a
 * JS file, not an HTML page, so it must never be used as a WebView source URL.
 *
 * During BVN + liveness verification the widget navigates to
 * liveness.dojah.services for the camera capture step. That origin must be
 * included in originWhitelist and allowed by the navigation predicate so the
 * WebView does not intercept and block it.
 */
export const DOJAH_WIDGET_ORIGIN = "https://identity.dojah.io";
export const DOJAH_LIVENESS_ORIGIN = "https://liveness.dojah.services";
// originWhitelist must cover every origin the widget navigates to internally.
// React Native WebView routes any origin NOT in this list to the system browser
// before the onShouldStartLoadWithRequest predicate even fires.
export const DOJAH_NAVIGATION_ORIGINS = [
  DOJAH_WIDGET_ORIGIN,
  DOJAH_LIVENESS_ORIGIN,
];
const WIDGET_ORIGIN = DOJAH_WIDGET_ORIGIN;

export type DojahNavigationRequest = {
  url: string;
  isTopFrame?: boolean;
  mainDocumentURL?: string;
  hasTargetFrame?: boolean;
};

/**
 * Returns a reason string if the navigation should be blocked, or null if it
 * should proceed. The liveness service is the only cross-origin destination the
 * widget uses; all other non-widget origins are rejected.
 *
 * We deliberately do NOT enforce isTopFrame, the exact pathname, or the host
 * query parameter here — the liveness embed URL structure has changed between
 * Dojah SDK versions and over-constraining it caused legitimate navigations to
 * be blocked (the "unsupported destination" regression).
 */
export function dojahNavigationRejection(
  request: DojahNavigationRequest,
): string | null {
  if (isDojahWidgetUrl(request.url)) return null;
  try {
    const target = new URL(request.url);
    // Reject credentials in any URL regardless of origin.
    if (target.username || target.password) return "url_credentials";
    // Allow the liveness capture origin; reject everything else.
    if (target.origin === DOJAH_LIVENESS_ORIGIN) return null;
    return "origin_not_allowed";
  } catch {
    return "invalid_url";
  }
}

export function isDojahNavigationAllowed(request: DojahNavigationRequest) {
  return dojahNavigationRejection(request) === null;
}

/**
 * Minimal postMessage bridge injected into the hosted widget page.
 *
 * The Dojah hosted flow communicates with the embedding page via
 * window.postMessage from the identity.dojah.io origin. We listen for those
 * messages and forward the normalised event type to React Native via
 * ReactNativeWebView.postMessage.
 *
 * We do NOT:
 *  - Replace window.postMessage (that broke targetOrigin validation in the
 *    liveness iframe and caused liveness to stall on some SDK versions).
 *  - Forward identity data, BVN, selfie payloads, or any raw message body.
 *  - Inject a DOM readiness detector — the widget bootstraps asynchronously
 *    via its own script and the DOM never exposes interactive controls to the
 *    parent frame while liveness runs in an iframe; a MutationObserver timeout
 *    would kill the session before the user finishes the camera step.
 *
 * The script is idempotent and safe to inject at both document start and end.
 */
export const DOJAH_BRIDGE_SCRIPT = `
(function () {
  if (window.__tallyDojahBridge) return;
  window.__tallyDojahBridge = true;
  function send(value) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(value)); } catch (_) {}
  }
  window.addEventListener('message', function (event) {
    if (event.origin !== 'https://identity.dojah.io') return;
    var data = event.data;
    try { if (typeof data === 'string') data = JSON.parse(data); } catch (_) { return; }
    if (!data || typeof data !== 'object') return;
    // Dojah EasyOnboard event aliases used across SDK versions.
    var aliases = {
      'connect.account.success': 'success',
      'connect.widget.close': 'close',
      'connect.account.error': 'error'
    };
    var type = aliases[data.type] || data.type;
    if (!type || ['success', 'close', 'error'].indexOf(type) < 0) return;
    send({
      type: type,
      fatal: type === 'error' && (
        data.type === 'connect.account.error' ||
        data.fatal === true ||
        !!(data.data && data.data.isFatal)
      )
    });
  });
})(); true;
`;

export type DojahWidgetMessage =
  | { type: "success"; fatal: false }
  | { type: "close"; fatal: false; ignoredAfterSuccess?: boolean }
  | { type: "error"; fatal: boolean }
  | { type: "other"; fatal: false };

export type DojahWidgetCallbacks = {
  onSubmitted: () => void;
  onClose: () => void;
  onError: () => void;
};

export function decodeDojahWidgetMessage(value: unknown): DojahWidgetMessage {
  let data = value;
  if (typeof value === "string") {
    try {
      data = JSON.parse(value);
    } catch {
      data = value;
    }
  }
  const item =
    data && typeof data === "object" ? (data as Record<string, unknown>) : null;
  const type = String(item?.type ?? item?.event ?? data ?? "")
    .trim()
    .toLowerCase();
  if (type === "success") return { type: "success", fatal: false };
  if (["close", "widget-closed", "widget_close"].includes(type)) {
    return { type: "close", fatal: false };
  }
  if (type === "error") {
    return {
      type: "error",
      fatal:
        item?.data && typeof item.data === "object"
          ? (item.data as Record<string, unknown>).isFatal === true ||
            item.fatal === true
          : item?.fatal === true,
    };
  }
  return { type: "other", fatal: false };
}

export function createDojahWidgetMessageDispatcher(
  callbacks: DojahWidgetCallbacks,
) {
  let ignoreNextClose = false;
  return (value: unknown): DojahWidgetMessage => {
    const message = decodeDojahWidgetMessage(value);
    if (message.type === "success") {
      ignoreNextClose = true;
      callbacks.onSubmitted();
    } else if (message.type === "close") {
      if (ignoreNextClose) {
        ignoreNextClose = false;
        return { ...message, ignoredAfterSuccess: true };
      }
      callbacks.onClose();
    } else if (message.type === "error" && message.fatal) {
      callbacks.onError();
    }
    return message;
  };
}

/**
 * The backend creates the identity session. This only turns the returned,
 * public widget configuration into the hosted-widget URL; no verification
 * decision is taken in the app.
 */
export function dojahWidgetUrl(
  session: KycSessionResponse,
  configuredPublicKey?: string,
) {
  const sessionPublicKey = session.publicKey?.trim();
  const environmentPublicKey = configuredPublicKey?.trim();
  if (
    sessionPublicKey &&
    environmentPublicKey &&
    sessionPublicKey !== environmentPublicKey
  ) {
    throw new Error(
      "Identity verification is temporarily unavailable. Please try again later.",
    );
  }
  const url = new URL(WIDGET_ORIGIN + "/");
  if (!session.widgetId?.trim() || !session.referenceId?.trim()) {
    throw new Error(
      "Identity verification session is incomplete. Please retry.",
    );
  }
  url.searchParams.set("widget_id", session.widgetId);
  url.searchParams.set("reference_id", session.referenceId);
  // Hosted links identify the published flow by widget_id. Keys/app IDs are
  // Connect SDK options, not hosted-link parameters; never put them in URLs.
  if (session.email) url.searchParams.set("email", session.email);
  return url.toString();
}

/** Exact HTTPS hosted origin only; this governs navigation, not subresources. */
export function isDojahWidgetUrl(url: string) {
  try {
    const parsed = new URL(url);
    return (
      parsed.origin === WIDGET_ORIGIN && !parsed.username && !parsed.password
    );
  } catch {
    return false;
  }
}
