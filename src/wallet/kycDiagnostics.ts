export type KycDiagnosticEndpoint =
  | "/api/wallet/kyc"
  | "/api/wallet/kyc/session"
  | "/api/wallet/account";

// Only static route segments may be printed. Unknown path components can
// contain BVN, email, references or bearer-like tokens, even without a query.
const SAFE_NAVIGATION_SEGMENTS = new Set([
  "active_liveness", "embed", "sdk", "liveness.js", "camera", "verify",
  "verification", "liveness", "callback", "complete", "index.html",
]);

export function sanitizedKycNavigationUrl(value: string) {
  try {
    const url = new URL(value);
    const scheme = ["https:", "http:", "about:", "blob:", "data:", "file:"].includes(url.protocol)
      ? url.protocol : "other:";
    // Never include opaque blob/data/file payloads or nested origins.
    if (scheme !== "https:" && scheme !== "http:") {
      return { scheme, hostname: "", path: value === "about:blank" ? "blank" : "[redacted]" };
    }
    return {
      scheme,
      hostname: url.hostname,
      path: url.pathname.split("/").map(part => !part || SAFE_NAVIGATION_SEGMENTS.has(part) ? part : "[redacted]").join("/"),
    };
  } catch {
    return { scheme: "invalid:", hostname: "", path: "[redacted]" };
  }
}

export function logKycNavigationBlocked(request: {
  url: string; mainDocumentURL?: string; isTopFrame?: boolean; hasTargetFrame?: boolean;
}, reason: string) {
  const destination = sanitizedKycNavigationUrl(request.url);
  const safeReason = ["origin_not_allowed", "url_credentials", "child_frame_not_confirmed",
    "embed_path_not_allowed", "embed_host_mismatch", "parent_not_allowed", "invalid_url", "popup_not_supported"].includes(reason) ? reason : "unknown";
  const details = {
    event: "webview_navigation_blocked",
    ...destination,
    reason: safeReason,
    isTopFrame: typeof request.isTopFrame === "boolean" ? request.isTopFrame : "missing",
    hasTargetFrame: typeof request.hasTargetFrame === "boolean" ? request.hasTargetFrame : "missing",
    ...(request.mainDocumentURL ? { parent: sanitizedKycNavigationUrl(request.mainDocumentURL) } : {}),
  };
  console.info("[KYC_DIAGNOSTIC]", JSON.stringify(details));
  return `${destination.scheme}//${destination.hostname}${destination.path} (${safeReason}; topFrame=${details.isTopFrame})`;
}

type KycDiagnosticDetails = {
  endpoint?: KycDiagnosticEndpoint;
  httpStatus?: number;
  errorCode?: string;
  machineCode?: string;
  nextStep?: string;
  widgetEvent?: string;
  webViewErrorCode?: number;
  webViewHttpStatus?: number;
  attempt?: number;
};

const SAFE_CODE = /^[a-z][a-z0-9]*(?:[_-][a-z0-9]+)*$/i;
const SAFE_ENDPOINTS = new Set<KycDiagnosticEndpoint>([
  "/api/wallet/kyc",
  "/api/wallet/kyc/session",
  "/api/wallet/account",
]);
const SAFE_STEPS = new Set([
  "verify_email",
  "verify_identity",
  "under_review",
  "submit_details",
  "opening_account",
  "done",
]);
const SAFE_WIDGET_EVENTS = new Set(["success", "close", "error", "other"]);
const SAFE_EVENTS = new Set([
  "request_started",
  "response_received",
  "request_failed",
  "backend_error",
  "status_decoded",
  "response_invalid",
  "session_decoded",
  "account_decoded",
  "status_check_failed",
  "poll_started",
  "poll_attempt",
  "poll_timeout",
  "poll_retry_after_read_error",
  "stage_transition",
  "session_start_requested",
  "session_ready",
  "session_start_failed",
  "widget_dismissed",
  "widget_session_stopped",
  "widget_opening",
  "widget_config_error",
  "widget_close_requested",
  "widget_submitted",
  "widget_error_status_check",
  "widget_closed_on_poll_timeout",
  "widget_closed_after_backend_transition",
  "webview_load_error",
  "webview_http_error",
  "widget_message",
  "widget_message_invalid",
  "widget_close_after_success_ignored",
]);

export function sanitizedKycMachineCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const code = value.trim();
  return SAFE_CODE.test(code) ? code : undefined;
}

export function kycMachineCodeFromResponse(value: unknown): string | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const item = value as Record<string, unknown>;
  return sanitizedKycMachineCode(item.code) || sanitizedKycMachineCode(item.error);
}

export function logKycDiagnostic(event: string, details: KycDiagnosticDetails = {}) {
  const safeDetails: KycDiagnosticDetails = {};
  if (details.endpoint && SAFE_ENDPOINTS.has(details.endpoint)) safeDetails.endpoint = details.endpoint;
  if (Number.isInteger(details.httpStatus)) safeDetails.httpStatus = details.httpStatus;
  if (sanitizedKycMachineCode(details.errorCode)) safeDetails.errorCode = details.errorCode;
  if (sanitizedKycMachineCode(details.machineCode)) safeDetails.machineCode = details.machineCode;
  if (details.nextStep && SAFE_STEPS.has(details.nextStep)) safeDetails.nextStep = details.nextStep;
  if (details.widgetEvent && SAFE_WIDGET_EVENTS.has(details.widgetEvent)) safeDetails.widgetEvent = details.widgetEvent;
  if (Number.isInteger(details.webViewErrorCode)) safeDetails.webViewErrorCode = details.webViewErrorCode;
  if (Number.isInteger(details.webViewHttpStatus)) safeDetails.webViewHttpStatus = details.webViewHttpStatus;
  if (Number.isSafeInteger(details.attempt) && details.attempt! >= 0) safeDetails.attempt = details.attempt;

  console.info("[KYC_DIAGNOSTIC]", JSON.stringify({
    event: SAFE_EVENTS.has(event) ? event : "lifecycle_event",
    ...safeDetails,
  }));
}
