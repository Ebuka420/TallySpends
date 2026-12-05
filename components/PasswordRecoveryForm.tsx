import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { ThemePalette } from "../src/theme";
import { getPasswordRecoveryCooldowns, normalizeRecoveryEmail, PasswordRecoveryError, recoveryWaitSeconds, requestPasswordReset, resetPassword, type RecoveryCooldowns } from "../src/security/passwordRecovery";

export default function PasswordRecoveryForm({ theme, initialEmail = "", onCancel, onSuccess, successLabel = "Back to sign in" }: {
  theme: ThemePalette; initialEmail?: string; onCancel: () => void; onSuccess: () => void; successLabel?: string;
}) {
  const [email, setEmail] = useState(initialEmail.includes("@") ? initialEmail : "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState<"requestCode" | "resetPassword" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cooldowns, setCooldowns] = useState<RecoveryCooldowns>({ requestCode: 0, resetPassword: 0 });
  const [now, setNow] = useState(Date.now);
  const mounted = useRef(false);
  const locked = useRef(false);
  const request = useRef<AbortController | null>(null);
  const fieldStyle = [styles.input, { color: theme.textPrimary, backgroundColor: theme.surfaceSoft, borderColor: theme.border }];
  const requestWait = recoveryWaitSeconds(cooldowns.requestCode, now);
  const resetWait = recoveryWaitSeconds(cooldowns.resetPassword, now);

  useEffect(() => {
    mounted.current = true;
    void getPasswordRecoveryCooldowns().then(value => { if (mounted.current) setCooldowns(value); })
      .catch(() => { if (mounted.current) setError("Couldn't load the retry timer. Please try again."); });
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const subscription = AppState.addEventListener("change", state => {
      setNow(Date.now());
      if (state === "background") { setCode(""); setPassword(""); setConfirmation(""); }
    });
    return () => { mounted.current = false; request.current?.abort(); clearInterval(timer); subscription.remove(); };
  }, []);

  const run = async (action: "requestCode" | "resetPassword") => {
    if (locked.current) return;
    if (action === "resetPassword" && password !== confirmation) { setError("Your new passwords do not match."); return; }
    locked.current = true;
    setBusy(action); setError(""); setNotice("");
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      if (action === "requestCode") {
        const message = await requestPasswordReset(email, controller.signal);
        if (mounted.current && !controller.signal.aborted) {
          setEmail(normalizeRecoveryEmail(email)); setSent(true); setCode(""); setNotice(message);
        }
      } else {
        await resetPassword(email, code, password, controller.signal);
        if (mounted.current && !controller.signal.aborted) { setPassword(""); setConfirmation(""); setCode(""); setDone(true); }
      }
    } catch (caught) {
      if (mounted.current) {
        setError(controller.signal.aborted
          ? action === "requestCode" ? "The request timed out. Check your email before requesting another code." : "The reset timed out. Try signing in with your new password before retrying."
          : caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
        if (caught instanceof PasswordRecoveryError && caught.retryAt) setCooldowns(value => ({ ...value, [action]: caught.retryAt }));
      }
    } finally {
      clearTimeout(timeout);
      // The service owns cooldowns so reopening this form cannot send extra mail.
      try { const value = await getPasswordRecoveryCooldowns(); if (mounted.current) setCooldowns(value); } catch { /* Keep the actionable error above. */ }
      request.current = null; locked.current = false;
      if (mounted.current) { setNow(Date.now()); setBusy(null); }
    }
  };

  const cancel = () => { request.current?.abort(); setCode(""); setPassword(""); setConfirmation(""); onCancel(); };
  const enterCode = () => {
    try { setEmail(normalizeRecoveryEmail(email)); setSent(true); setError(""); setNotice(""); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Enter your account email."); }
  };

  if (done) return <View style={styles.container}>
    <Text accessibilityRole="header" style={[styles.title, { color: theme.textPrimary }]}>Password updated</Text>
    <Text style={[styles.body, { color: theme.textSecondary }]}>Your account password has been changed. Sign in using your new password.</Text>
    <Pressable accessibilityRole="button" onPress={onSuccess} style={[styles.button, { backgroundColor: theme.accent }]}><Text style={{ color: theme.onAccent, fontWeight: "700" }}>{successLabel}</Text></Pressable>
  </View>;

  const submitDisabled = !!busy || (sent ? resetWait > 0 : requestWait > 0);
  return <View style={styles.container}>
    <Text accessibilityRole="header" style={[styles.title, { color: theme.textPrimary }]}>{sent ? "Reset your password" : "Forgot password?"}</Text>
    <Text style={[styles.body, { color: theme.textSecondary }]}>{sent ? "Enter the six-digit code from your email and choose a new password." : "Enter your account email to request a six-digit reset code."}</Text>
    <TextInput accessibilityLabel="Account email" value={email} onChangeText={setEmail} editable={!busy && !sent} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" placeholder="Email address" placeholderTextColor={theme.textSecondary} style={fieldStyle} />
    {sent && <>
      <TextInput accessibilityLabel="Six-digit reset code" value={code} onChangeText={value => setCode(value.replace(/\D/g, "").slice(0, 6))} editable={!busy} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoCorrect={false} maxLength={6} placeholder="6-digit reset code" placeholderTextColor={theme.textSecondary} style={fieldStyle} />
      <TextInput accessibilityLabel="New password" value={password} onChangeText={setPassword} editable={!busy} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" placeholder="New password (at least 6 characters)" placeholderTextColor={theme.textSecondary} style={fieldStyle} />
      <TextInput accessibilityLabel="Confirm new password" value={confirmation} onChangeText={setConfirmation} editable={!busy} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" placeholder="Confirm new password" placeholderTextColor={theme.textSecondary} style={fieldStyle} />
    </>}
    {!!notice && <Text accessibilityLiveRegion="polite" style={[styles.body, { color: theme.textSecondary }]}>{notice}</Text>}
    {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.body, { color: theme.danger }]}>{error}</Text>}
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: submitDisabled, busy: !!busy }} disabled={submitDisabled} onPress={() => void run(sent ? "resetPassword" : "requestCode")} style={[styles.button, { backgroundColor: theme.accent, opacity: submitDisabled ? 0.6 : 1 }]}>
      {busy ? <ActivityIndicator color={theme.onAccent} accessibilityLabel={busy === "requestCode" ? "Requesting reset code" : "Resetting password"} />
        : <Text style={{ color: theme.onAccent, fontWeight: "700" }}>{sent ? resetWait ? `Try again in ${resetWait}s` : "Reset password" : requestWait ? `Request again in ${requestWait}s` : "Send reset code"}</Text>}
    </Pressable>
    {sent ? <>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!busy || requestWait > 0 }} disabled={!!busy || requestWait > 0} onPress={() => void run("requestCode")}>
        <Text style={[styles.link, { color: theme.accent, opacity: busy || requestWait ? 0.6 : 1 }]}>{requestWait ? `Resend code in ${requestWait}s` : "Resend code"}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => { setSent(false); setCode(""); setPassword(""); setConfirmation(""); setError(""); setNotice(""); }}>
        <Text style={[styles.link, { color: theme.accent }]}>Use a different email</Text>
      </Pressable>
    </> : <Pressable accessibilityRole="button" disabled={!!busy} onPress={enterCode}><Text style={[styles.link, { color: theme.accent }]}>I already have a code</Text></Pressable>}
    <Pressable accessibilityRole="button" onPress={cancel}><Text style={[styles.link, { color: theme.accent }]}>Cancel</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({ container: { gap: 14 }, title: { fontSize: 22, fontWeight: "700", textAlign: "center" }, body: { fontSize: 13, lineHeight: 19, textAlign: "center", marginBottom: 4 }, input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 14 }, button: { minHeight: 48, borderRadius: 13, alignItems: "center", justifyContent: "center", marginTop: 4 }, link: { textAlign: "center", fontWeight: "600", paddingVertical: 8, minHeight: 40 } });
