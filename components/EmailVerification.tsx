import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { createApiRequest, type ApiRequest } from "../src/network";
import { getProfileSnapshot, subscribeProfile } from "../src/profile/repository";
import { readEmailStatus, verificationPendingKey, verificationResender, verifyEmailCode, type EmailStatus } from "../src/security/emailVerification";
import { useAppStore } from "../src/store";
import { useSecurity } from "./SecurityGate";

type State = { status: EmailStatus | null; error: string; busy: boolean; refresh: () => Promise<void>; verify: (code: string) => Promise<void>; resend: () => Promise<void>; dismiss: () => Promise<void> };
const Context = createContext<State | null>(null);
export function useEmailVerification() { const value = useContext(Context); if (!value) throw new Error("Email verification unavailable"); return value; }
export function EmailVerificationProvider({ children }: { children: ReactNode }) {
  const profile = useSyncExternalStore(subscribeProfile, getProfileSnapshot, getProfileSnapshot);
  const { isAuthenticated, setupIncomplete } = useAppStore();
  const owner = profile.scope;
  const canVerify = isAuthenticated ? undefined : !!owner && setupIncomplete && !!profile.token;
  return <AccountVerification key={owner || "signed-out"} owner={owner} canVerify={canVerify}>{children}</AccountVerification>;
}
function AccountVerification({ owner, canVerify = false, children }: { owner: string | null; canVerify?: boolean; children: ReactNode }) {
  const store = useAppStore();
  const security = useSecurity();
  const router = useRouter();
  const [status, setStatus] = useState<EmailStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const controllers = useRef(new Set<AbortController>());
  const active = useRef(false);
  const mutating = useRef(false);
  const reading = useRef(false);
  const revision = useRef(0);
  const current = useRef(store); current.current = store;
  const valid = () => active.current && !!owner && getProfileSnapshot().scope === owner;
  const run = async <T,>(action: (request: ApiRequest) => Promise<T>): Promise<T> => {
    if (!valid()) throw new Error("Unlock your account to continue.");
    const controller = new AbortController(); controllers.current.add(controller);
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const snapshot = getProfileSnapshot();
      const request = createApiRequest({ token: snapshot.token || current.current.token, refreshToken: snapshot.refreshToken || current.current.refreshToken,
        saveTokens: async (token, refresh) => {
          if (!valid() || controller.signal.aborted) throw new Error("Account changed.");
          await current.current.login(token, refresh, undefined, { activate: false });
        } }, controller.signal);
      const result = await action(request);
      if (!valid() || controller.signal.aborted) throw new Error("Request interrupted. Please check the status again.");
      return result;
    } finally { clearTimeout(timer); controllers.current.delete(controller); }
  };
  const refresh = async () => {
    if (!valid() || reading.current || mutating.current) return;
    reading.current = true;
    const started = revision.current;
    try {
      const value = await run(readEmailStatus);
      if (valid() && started === revision.current) {
        setStatus(value); setError("");
        if (value.emailVerified && owner) void AsyncStorage.removeItem(verificationPendingKey(owner)).catch(() => {});
      }
    } catch { if (valid() && started === revision.current) setError("Couldn't check email verification. Tap to retry."); }
    finally { if (started === revision.current) reading.current = false; }
  };
  const refreshRef = useRef(refresh); refreshRef.current = refresh;
  useEffect(() => {
    active.current = !!owner && (security.unlocked || canVerify);
    if (active.current && owner) {
      void refreshRef.current();
      void AsyncStorage.getItem(verificationPendingKey(owner)).then(pending => {
        if (pending === "true" && active.current && getProfileSnapshot().scope === owner) router.replace("/verify-email" as never);
      }).catch(() => {});
    }
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void refreshRef.current();
      else { revision.current++; reading.current = false; controllers.current.forEach(c => c.abort()); }
    });
    return () => { active.current = false; revision.current++; reading.current = false; controllers.current.forEach(c => c.abort()); subscription.remove(); };
  }, [owner, security.unlocked, canVerify]);
  const dismiss = async () => { if (owner) await AsyncStorage.removeItem(verificationPendingKey(owner)); };
  const mutate = async (action: "verify" | "resend", code = "") => {
    if (mutating.current) throw new Error("Please wait for the current request.");
    mutating.current = true; revision.current++; reading.current = false; setBusy(true);
    try {
      if (action === "verify") {
        await run(request => verifyEmailCode(code, request));
        setStatus(previous => ({ email: previous?.email || getProfileSnapshot().profile.email, emailVerified: true }));
        setError(""); await dismiss().catch(() => {});
      } else await run(request => verificationResender.send(request));
    } finally { mutating.current = false; setBusy(false); }
  };
  return <Context.Provider value={{ status, error, busy, refresh, verify: code => mutate("verify", code), resend: () => mutate("resend"), dismiss }}>{children}</Context.Provider>;
}
export function EmailVerificationBanner() {
  const { status, error, refresh } = useEmailVerification();
  const { theme } = useAppStore();
  const router = useRouter();
  if (status?.emailVerified === true || (!status && !error)) return null;
  return <Pressable accessibilityRole="button" onPress={() => error && !status ? void refresh() : router.push("/verify-email" as never)} style={{ marginVertical: 12, padding: 16, borderRadius: 18, backgroundColor: theme.accentSoft, borderWidth: 1, borderColor: theme.border }}>
    <Text style={{ color: theme.textPrimary, fontWeight: "700" }}>{status?.emailVerified === false ? "Verify your email" : "Check email verification"}</Text>
    <Text style={{ color: theme.textSecondary, marginTop: 4 }}>{status?.emailVerified === false ? "Enter the code we emailed you. You can keep using TallySpends." : error}</Text>
  </Pressable>;
}
