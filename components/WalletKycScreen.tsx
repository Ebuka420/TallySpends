import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ActivityIndicator,
    AppState,
    Linking,
    Modal,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import type {
    WebViewErrorEvent,
    WebViewHttpErrorEvent,
    WebViewMessageEvent,
    WebViewNavigation,
} from "react-native-webview/lib/WebViewTypes";
import { useMotionReduced } from "../src/motion/Motion";
import { useAppStore } from "../src/store";
import { supportEmail } from "../src/support/care";
import type { ThemePalette } from "../src/theme";
import { useApi } from "../src/useApi";
import {
    createDojahWidgetMessageDispatcher,
    DOJAH_BRIDGE_SCRIPT,
    DOJAH_NAVIGATION_ORIGINS,
    dojahWidgetUrl,
} from "../src/wallet/dojah";
import {
    isKycIdentityConflict,
    kycFieldErrors,
    type KycField,
} from "../src/wallet/kyc";
import { logKycDiagnostic } from "../src/wallet/kycDiagnostics";
import { useKyc } from "../src/wallet/useKyc";
import { BudgetButton, BudgetCard, BudgetCopy, BudgetFrame } from "./BudgetUI";

const nigerianStates = [
  "Abia",
  "Adamawa",
  "Akwa Ibom",
  "Anambra",
  "Bauchi",
  "Bayelsa",
  "Benue",
  "Borno",
  "Cross River",
  "Delta",
  "Ebonyi",
  "Edo",
  "Ekiti",
  "Enugu",
  "FCT",
  "Gombe",
  "Imo",
  "Jigawa",
  "Kaduna",
  "Kano",
  "Katsina",
  "Kebbi",
  "Kogi",
  "Kwara",
  "Lagos",
  "Nasarawa",
  "Niger",
  "Ogun",
  "Ondo",
  "Osun",
  "Oyo",
  "Plateau",
  "Rivers",
  "Sokoto",
  "Taraba",
  "Yobe",
  "Zamfara",
];

function Field({
  label,
  value,
  onChange,
  theme,
  secure = false,
  placeholder,
  error,
  disabled,
  onBlur,
  phone = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  theme: ThemePalette;
  secure?: boolean;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  onBlur?: () => void;
  phone?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: theme.textSecondary }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error}
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        editable={!disabled}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        secureTextEntry={secure}
        autoCorrect={false}
        keyboardType={secure ? "number-pad" : phone ? "phone-pad" : "default"}
        autoCapitalize={secure || phone ? "none" : "words"}
        maxLength={secure ? 11 : undefined}
        style={{
          color: theme.textPrimary,
          backgroundColor: theme.surface,
          borderColor: error ? theme.danger : theme.border,
          borderWidth: 1,
          borderRadius: 14,
          padding: 16,
        }}
      />
      {!!error && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: theme.danger, fontSize: 12 }}
        >
          {error}
        </Text>
      )}
    </View>
  );
}

export function IdentityWidget({
  url,
  onClose,
  onSubmitted,
  onError,
  theme,
}: {
  url: string;
  onClose: () => void;
  onSubmitted: () => void;
  onError: () => void;
  theme: ThemePalette;
}) {
  const reduced = useMotionReduced();
  const insets = useSafeAreaInsets();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const webViewRef = useRef<any>(null);
  const canGoBack = useRef(false);
  const callbacks = useRef({ onSubmitted, onClose, onError });
  callbacks.current = { onSubmitted, onClose, onError };

  const fail = useCallback((message: string) => {
    setLoadError(message);
    callbacks.current.onError();
  }, []);

  const dispatchWidgetMessage = useMemo(
    () =>
      createDojahWidgetMessageDispatcher({
        onSubmitted: () => callbacks.current.onSubmitted(),
        onClose: () => callbacks.current.onClose(),
        onError: () => callbacks.current.onError(),
      }),
    // Re-create dispatcher only on retry so the ignoreNextClose flag resets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [attempt],
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const raw = event.nativeEvent.data;
        const message = dispatchWidgetMessage(raw);
        logKycDiagnostic("widget_message", { widgetEvent: message.type });
        if (message.type === "close" && message.ignoredAfterSuccess) {
          logKycDiagnostic("widget_close_after_success_ignored");
        }
      } catch {
        logKycDiagnostic("widget_message_invalid");
      }
    },
    [dispatchWidgetMessage],
  );

  const handleWebViewError = useCallback(
    (event: WebViewErrorEvent) => {
      const code = event.nativeEvent.code;
      logKycDiagnostic("webview_load_error", { webViewErrorCode: code });
      // -999 is a cancelled navigation (e.g. a redirect absorbed by the
      // WebView itself) — not a real failure.
      if (code === -999) return;
      fail(
        code === -1003
          ? "The verification server could not be reached. Check your connection and retry."
          : "The verification page could not load. Check your connection and retry.",
      );
    },
    [fail],
  );

  const handleHttpError = useCallback(
    (event: WebViewHttpErrorEvent) => {
      const statusCode = event.nativeEvent.statusCode;
      logKycDiagnostic("webview_http_error", { webViewHttpStatus: statusCode });
      // Only surface a hard failure for the main document, not for subresources.
      const failedUrl = event.nativeEvent.url;
      if (failedUrl === url) {
        fail(
          `The verification service returned an error (HTTP ${statusCode}). Please retry.`,
        );
      }
    },
    [url, fail],
  );

  return (
    <Modal
      visible
      animationType={reduced ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          minHeight: 0,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          backgroundColor: theme.background,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 20,
            paddingVertical: 16,
            borderBottomWidth: 1,
            borderColor: theme.border,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close identity verification"
            accessibilityHint="Closes the verification window and checks your status"
            onPress={onClose}
            style={{
              width: 48,
              height: 48,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="close" size={25} color={theme.textPrimary} />
          </Pressable>
          <Text
            accessibilityRole="header"
            style={{
              color: theme.textPrimary,
              fontSize: 18,
              fontWeight: "700",
              flex: 1,
            }}
          >
            Verify your identity
          </Text>
          <Ionicons
            name="lock-closed-outline"
            size={17}
            color={theme.textSecondary}
          />
        </View>
        {loadError ? (
          <View
            style={{ flex: 1, padding: 24, justifyContent: "center", gap: 16 }}
          >
            <Text
              accessibilityRole="alert"
              style={{ color: theme.textPrimary }}
            >
              {loadError}
            </Text>
            <BudgetButton
              theme={theme}
              title="Retry verification"
              onPress={() => {
                setLoadError(null);
                setAttempt((v) => v + 1);
              }}
            />
          </View>
        ) : (
          <WebView
            key={attempt}
            ref={webViewRef}
            style={{ flex: 1, minHeight: 0 }}
            source={{ uri: url }}
            /**
             * originWhitelist must include both the widget origin and the
             * liveness origin. Any URL NOT in this list is routed to the system
             * browser by React Native WebView before onShouldStartLoadWithRequest
             * fires — which is what caused liveness to open Safari/Chrome.
             */
            originWhitelist={DOJAH_NAVIGATION_ORIGINS}
            /**
             * setSupportMultipleWindows={false} absorbs window.open() popups
             * silently inside the same WebView instead of routing them externally
             * or firing onOpenWindow. The widget uses popups for some OAuth flows;
             * absorbing them keeps the session alive.
             */
            setSupportMultipleWindows={false}
            allowFileAccess={false}
            onError={handleWebViewError}
            onHttpError={handleHttpError}
            javaScriptEnabled
            domStorageEnabled
            thirdPartyCookiesEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            /**
             * "grant" auto-approves camera/microphone permission requests from
             * the WebView. "prompt" silently fails on iOS because WKWebView
             * does not surface a native permission prompt for media capture
             * requests originating in a WebView.
             */
            mediaCapturePermissionGrantType="grant"
            geolocationEnabled
            startInLoadingState
            injectedJavaScriptBeforeContentLoaded={DOJAH_BRIDGE_SCRIPT}
            injectedJavaScript={DOJAH_BRIDGE_SCRIPT}
            onMessage={handleMessage}
            onNavigationStateChange={(navState: WebViewNavigation): void => {
              canGoBack.current = navState.canGoBack;
            }}
            onContentProcessDidTerminate={() =>
              fail("Verification was interrupted. Please retry.")
            }
            onRenderProcessGone={() =>
              fail("Verification was interrupted. Please retry.")
            }
            renderLoading={() => (
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ActivityIndicator color={theme.accent} />
              </View>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

export default function WalletKycScreen() {
  const api = useApi();
  const { theme } = useAppStore();
  return (
    <BudgetFrame title="Wallet verification" theme={theme} backTo="/wallet">
      <KycVerification key={api.owner ?? "signed-out"} />
    </BudgetFrame>
  );
}

/** Mount within an owner-keyed screen so sensitive form/widget state cannot cross accounts. */
export function KycVerification() {
  const { theme, profileAddressDetails, profilePhoneNumber } = useAppStore();
  const router = useRouter();
  const kyc = useKyc();
  const [widgetUrl, setWidgetUrl] = useState<string | null>(null);
  const [bvn, setBvn] = useState("");
  const [enteredAddress, setAddressLine1] = useState<string>();
  const [enteredCity, setCity] = useState<string>();
  const [enteredState, setState] = useState<string>();
  const [enteredPhone, setPhoneNumber] = useState<string>();
  const addressLine1 = enteredAddress ?? profileAddressDetails?.line1 ?? "";
  const city = enteredCity ?? profileAddressDetails?.city ?? "";
  const state = enteredState ?? profileAddressDetails?.state ?? "";
  const phoneNumber = enteredPhone ?? profilePhoneNumber ?? "";
  const [formError, setFormError] = useState("");
  const [pendingMessage, setPendingMessage] = useState("");
  const [touched, setTouched] = useState<Partial<Record<KycField, boolean>>>(
    {},
  );
  const [attempted, setAttempted] = useState(false);
  const [consentGiven, setConsentGiven] = useState(false);
  const alive = useRef(true);
  const widgetStatusCheckInProgress = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useFocusEffect(
    useCallback(
      () => () => {
        setBvn("");
      },
      [],
    ),
  );
  useEffect(() => {
    const listener = AppState.addEventListener("change", (value) => {
      if (value !== "active") setBvn("");
    });
    return () => listener.remove();
  }, []);
  const displayName = [
    kyc.status?.verifiedFirstName,
    kyc.status?.verifiedLastName,
  ]
    .filter(Boolean)
    .join(" ");
  const needsPhone = kyc.status?.needsPhone === true;
  /**
   * Staging-only: Dojah sandbox returns the same phone number for many test
   * BVNs, which causes Anchor customer-uniqueness conflicts. The backend now
   * accepts phoneNumber in POST /api/wallet/kyc even when needsPhone is false,
   * so we always send the user's phone on staging to ensure uniqueness.
   * EXPO_PUBLIC_STAGING_PHONE_WORKAROUND is never set in production builds.
   */
  const stagingPhoneWorkaround =
    process.env.EXPO_PUBLIC_STAGING_PHONE_WORKAROUND === "true";
  const phoneRequired = needsPhone || stagingPhoneWorkaround;
  const stage = kyc.nextStep;
  const busy = kyc.loading || kyc.submitting;
  const identityConflict = isKycIdentityConflict(kyc.errorCode);
  const payload = {
    bvn,
    addressLine1,
    city,
    state,
    ...(phoneRequired ? { phoneNumber } : {}),
  };
  const errors = kycFieldErrors(payload, phoneRequired);
  const field = (name: KycField, update: (value: string) => void) => ({
    theme,
    disabled: busy,
    error: attempted || touched[name] ? errors[name] : undefined,
    onBlur: () => setTouched((current) => ({ ...current, [name]: true })),
    onChange: (value: string) => {
      update(value);
      kyc.clearError();
      setFormError("");
      setPendingMessage("");
      setTouched((current) => ({ ...current, [name]: true }));
    },
  });
  const submit = async () => {
    if (busy || identityConflict) return;
    setAttempted(true);
    if (Object.keys(errors).length) return;
    setFormError("");
    setPendingMessage("");
    if (needsPhone && !phoneNumber.trim()) {
      setFormError("A phone number is required to continue.");
      return;
    }
    const ok = await kyc.submitDetails({
      bvn,
      addressLine1,
      city,
      state,
      ...(phoneRequired ? { phoneNumber } : {}),
      ...(kyc.status?.verifiedFirstName
        ? { firstName: kyc.status.verifiedFirstName }
        : {}),
      ...(kyc.status?.verifiedLastName
        ? { lastName: kyc.status.verifiedLastName }
        : {}),
    });
    if (ok && alive.current) setBvn("");
  };
  const contactSupport = async () => {
    const subject = "Wallet identity verification";
    const body =
      "I need help resolving an identity conflict while setting up my wallet. Please provide secure account-recovery steps. I will not include my BVN, OTP, password or PIN in this email.";
    try {
      await Linking.openURL(
        `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
      );
    } catch {
      setFormError(
        `Couldn't open your email app. Contact ${supportEmail} for account recovery.`,
      );
    }
  };
  const startWidget = async () => {
    if (!consentGiven) return; // Consent is required before creating a session
    setFormError("");
    setPendingMessage("");
    const session = await kyc.startIdentitySession();
    if (!session || !alive.current) return;
    try {
      setWidgetUrl(
        dojahWidgetUrl(session, process.env.EXPO_PUBLIC_DOJAH_PUBLIC_KEY),
      );
      logKycDiagnostic("widget_opening");
      kyc.startStatusPolling();
    } catch (error) {
      logKycDiagnostic("widget_config_error", {
        errorCode: "widget_configuration_invalid",
      });
      setFormError(
        error instanceof Error
          ? error.message
          : "Couldn't start identity verification.",
      );
      await kyc.onWidgetDismissed();
    }
  };
  const closeWidget = useCallback(async () => {
    logKycDiagnostic("widget_close_requested");
    setWidgetUrl(null);
    const confirmed = await kyc.onWidgetDismissed();
    if (!alive.current) return;
    if (!confirmed) {
      setPendingMessage(
        "Couldn't confirm your verification status. Check status before retrying.",
      );
    } else if (confirmed.nextStep === "verify_identity") {
      setPendingMessage(
        "Your identity verification is still pending, not rejected.",
      );
    } else {
      setPendingMessage("");
      setFormError("");
    }
  }, [kyc.onWidgetDismissed]);
  const refreshWidgetStatus = useCallback(
    async (reason: "submitted" | "webview_error") => {
      if (widgetStatusCheckInProgress.current) return;
      widgetStatusCheckInProgress.current = true;
      logKycDiagnostic(
        reason === "submitted"
          ? "widget_submitted"
          : "widget_error_status_check",
      );
      try {
        const confirmed = await kyc.refreshStatus();
        if (!alive.current) return;
        if (!confirmed) {
          setPendingMessage(
            "Couldn't confirm your verification status. Check status shortly.",
          );
        } else if (confirmed.nextStep === "verify_identity") {
          setPendingMessage(
            reason === "submitted"
              ? "Verification submitted. Waiting for backend confirmation."
              : "Your verification is still pending.",
          );
        } else {
          setPendingMessage("");
          setFormError("");
        }
      } finally {
        widgetStatusCheckInProgress.current = false;
      }
    },
    [kyc.refreshStatus],
  );
  const handleWidgetSubmitted = useCallback(() => {
    kyc.startStatusPolling();
    void refreshWidgetStatus("submitted");
  }, [refreshWidgetStatus, kyc.startStatusPolling]);
  const handleWidgetError = useCallback(() => {
    void refreshWidgetStatus("webview_error");
  }, [refreshWidgetStatus]);
  useEffect(() => {
    if (!widgetUrl) return;
    if (kyc.errorCode === "status_check_timeout") {
      // A status polling deadline must not interrupt document/liveness capture.
      return;
    }
    if (!stage || stage === "verify_identity") return;
    logKycDiagnostic("widget_closed_after_backend_transition", {
      nextStep: stage,
    });
    setWidgetUrl(null);
    setPendingMessage("");
    setFormError("");
    kyc.onWidgetProgressed();
  }, [widgetUrl, stage, kyc.errorCode, kyc.onWidgetProgressed]);
  const states = useMemo(
    () =>
      nigerianStates.filter((value) =>
        value.toLowerCase().includes(state.toLowerCase()),
      ),
    [state],
  );

  return (
    <>
      {widgetUrl && (
        <IdentityWidget
          url={widgetUrl}
          onClose={closeWidget}
          onSubmitted={() => void handleWidgetSubmitted()}
          onError={() => void handleWidgetError()}
          theme={theme}
        />
      )}
      {kyc.error && (
        <BudgetCard theme={theme}>
          <BudgetCopy theme={theme} error>
            {kyc.error}
          </BudgetCopy>
          <BudgetButton
            theme={theme}
            title={identityConflict ? "Contact support" : "Check status"}
            disabled={busy}
            onPress={() =>
              void (identityConflict ? contactSupport() : kyc.refreshStatus())
            }
          />
          {identityConflict && (
            <BudgetButton
              theme={theme}
              title="Check resolution"
              secondary
              disabled={busy}
              onPress={() => void kyc.refreshStatus()}
            />
          )}
        </BudgetCard>
      )}
      {formError && (
        <BudgetCopy theme={theme} error>
          {formError}
        </BudgetCopy>
      )}
      {pendingMessage && (
        <View
          style={{
            borderLeftWidth: 3,
            borderLeftColor: "#f59e0b",
            borderRadius: 8,
          }}
        >
          <BudgetCard theme={theme}>
            <Ionicons name="time-outline" size={24} color="#f59e0b" />
            <BudgetCopy theme={theme}>{pendingMessage}</BudgetCopy>
            <BudgetButton
              theme={theme}
              title={kyc.loading ? "Checking…" : "Check status"}
              disabled={kyc.loading}
              onPress={() => {
                setPendingMessage("");
                void kyc.refreshStatus();
              }}
            />
          </BudgetCard>
        </View>
      )}
      {!stage && !kyc.error && (
        <BudgetCard theme={theme}>
          <ActivityIndicator color={theme.accent} />
          <BudgetCopy theme={theme}>
            Checking your wallet verification…
          </BudgetCopy>
        </BudgetCard>
      )}
      {stage === "verify_email" && (
        <BudgetCard theme={theme}>
          <Ionicons name="mail-outline" size={28} color={theme.accent} />
          <Text
            style={{
              color: theme.textPrimary,
              fontSize: 22,
              fontWeight: "700",
            }}
          >
            Verify your email first
          </Text>
          <BudgetCopy theme={theme}>
            Your wallet can be set up after email verification is complete.
          </BudgetCopy>
          <BudgetButton
            theme={theme}
            title="Verify email"
            onPress={() => router.push("/verify-email")}
          />
        </BudgetCard>
      )}
      {stage === "verify_identity" && !kyc.error && !pendingMessage && (
        <BudgetCard theme={theme}>
          <Ionicons
            name="shield-checkmark-outline"
            size={30}
            color={theme.accent}
          />
          <Text
            style={{
              color: theme.textPrimary,
              fontSize: 22,
              fontWeight: "700",
            }}
          >
            Verify your identity
          </Text>
          <BudgetCopy theme={theme}>
            We partner with Dojah, a secure identity verification service, to
            confirm your identity using your BVN and a selfie.
          </BudgetCopy>
          <BudgetCopy theme={theme}>
            Your BVN is shared securely with our banking partner to verify you
            and open your account. We never store your full BVN.
          </BudgetCopy>
          <View
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}
          >
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: consentGiven }}
              accessibilityLabel="I agree to TallySpends and Dojah verifying my identity using my BVN and a selfie."
              onPress={() => setConsentGiven((v) => !v)}
              style={{
                width: 22,
                height: 22,
                borderRadius: 5,
                borderWidth: 2,
                borderColor: consentGiven ? theme.accent : theme.border,
                backgroundColor: consentGiven ? theme.accent : "transparent",
                alignItems: "center",
                justifyContent: "center",
                marginTop: 2,
                flexShrink: 0,
              }}
            >
              {consentGiven && (
                <Ionicons name="checkmark" size={14} color={theme.onAccent} />
              )}
            </Pressable>
            <Pressable
              accessibilityRole="none"
              onPress={() => setConsentGiven((v) => !v)}
              style={{ flex: 1 }}
            >
              <Text
                style={{
                  color: theme.textSecondary,
                  fontSize: 13,
                  lineHeight: 19,
                }}
              >
                I agree to TallySpends and Dojah verifying my identity using my
                BVN and a selfie.{" "}
                <Text
                  style={{
                    color: theme.accent,
                    textDecorationLine: "underline",
                  }}
                  onPress={async () => {
                    try {
                      await Linking.openURL("https://tallyspends.com/privacy");
                    } catch {
                      setFormError("Couldn't open Privacy Policy.");
                    }
                  }}
                >
                  Privacy Policy
                </Text>
              </Text>
            </Pressable>
          </View>
          <BudgetButton
            theme={theme}
            title={busy ? "Preparing secure check…" : "Continue"}
            disabled={busy || !consentGiven}
            onPress={() => void startWidget()}
          />
        </BudgetCard>
      )}
      {stage === "under_review" && (
        <BudgetCard theme={theme}>
          <Ionicons name="time-outline" size={30} color={theme.accent} />
          <Text
            style={{
              color: theme.textPrimary,
              fontSize: 22,
              fontWeight: "700",
            }}
          >
            Verification under review
          </Text>
          <BudgetCopy theme={theme}>
            {kyc.status?.message ||
              "We’re reviewing your information. You don’t need to submit it again."}
          </BudgetCopy>
          <BudgetButton
            theme={theme}
            title={busy ? "Checking…" : "Check status"}
            disabled={busy}
            onPress={() => void kyc.refreshStatus()}
          />
        </BudgetCard>
      )}
      {stage === "submit_details" && (
        <>
          <BudgetCard theme={theme}>
            <Text
              style={{
                color: theme.textPrimary,
                fontSize: 22,
                fontWeight: "700",
              }}
            >
              Confirm your details
            </Text>
            <BudgetCopy theme={theme}>
              {displayName ? `Verified as ${displayName}. ` : ""}These details
              are sent securely to create your dedicated wallet account.
            </BudgetCopy>
          </BudgetCard>
          <Field
            label="Bank Verification Number (BVN)"
            value={bvn}
            {...field("bvn", (value) => setBvn(value.replace(/\D/g, "")))}
            secure
            placeholder="11 digits"
          />
          <Field
            label="Residential address"
            value={addressLine1}
            {...field("addressLine1", setAddressLine1)}
          />
          <Field label="City" value={city} {...field("city", setCity)} />
          <View style={{ gap: 6 }}>
            <Field label="State" value={state} {...field("state", setState)} />
            {!busy && !nigerianStates.includes(state) && (
              <ScrollView
                horizontal
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 8 }}
              >
                {states.map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    onPress={() => {
                      setState(value);
                      kyc.clearError();
                      setFormError("");
                    }}
                    style={{
                      backgroundColor: theme.accentSoft,
                      borderRadius: 14,
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                    }}
                  >
                    <Text style={{ color: theme.accent, fontWeight: "600" }}>
                      {value}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
          {phoneRequired && (
            <Field
              label="Phone number"
              value={phoneNumber}
              {...field("phoneNumber", setPhoneNumber)}
              phone
              placeholder="e.g. 08012345678"
            />
          )}
          <BudgetCopy theme={theme}>
            Your BVN is shared securely with our banking partner to verify you
            and open your account. We never store your full BVN.
          </BudgetCopy>
          <BudgetButton
            theme={theme}
            title={
              kyc.submitting ? "Submitting securely…" : "Create wallet account"
            }
            disabled={busy || identityConflict}
            onPress={() => void submit()}
          />
        </>
      )}
      {stage === "opening_account" && (
        <BudgetCard theme={theme}>
          <ActivityIndicator color={theme.accent} size="large" />
          <Text
            style={{
              color: theme.textPrimary,
              fontSize: 22,
              fontWeight: "700",
            }}
          >
            Creating your account
          </Text>
          <BudgetCopy theme={theme}>
            {kyc.polling
              ? "This usually takes a moment. We’ll check automatically while this screen is open."
              : "Your request is being processed. You can safely check again later."}
          </BudgetCopy>
          <BudgetButton
            theme={theme}
            title="Check status"
            disabled={busy}
            secondary
            onPress={() => void kyc.refreshStatus()}
          />
        </BudgetCard>
      )}
      {stage === "done" && (
        <BudgetCard theme={theme}>
          <Ionicons
            name="checkmark-circle-outline"
            size={34}
            color={theme.success}
          />
          <Text
            style={{
              color: theme.textPrimary,
              fontSize: 22,
              fontWeight: "700",
            }}
          >
            Verification complete
          </Text>
          {kyc.account ? (
            <>
              <BudgetCopy theme={theme}>Dedicated account number</BudgetCopy>
              <Text
                selectable
                style={{
                  color: theme.textPrimary,
                  fontSize: 27,
                  fontWeight: "700",
                  letterSpacing: 1,
                }}
              >
                {kyc.account.accountNumber}
              </Text>
              <BudgetCopy theme={theme}>
                {kyc.account.bankName} · {kyc.account.accountName}
              </BudgetCopy>
              <BudgetButton
                theme={theme}
                title="Open wallet"
                onPress={() => router.replace("/wallet")}
              />
            </>
          ) : (
            <>
              <BudgetCopy theme={theme}>
                We’re confirming your account details now.
              </BudgetCopy>
              <BudgetButton
                theme={theme}
                title={busy ? "Refreshing…" : "Refresh details"}
                disabled={busy}
                onPress={() => void kyc.refreshStatus()}
              />
            </>
          )}
        </BudgetCard>
      )}
    </>
  );
}
