import { useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useEmailVerification } from "../components/EmailVerification";
import { verificationResender } from "../src/security/emailVerification";
import { useAppStore } from "../src/store";

export default function VerifyEmailScreen() {
  const { theme, isAuthenticated, setupIncomplete, onboardingStage, logout } = useAppStore();
  const verification = useEmailVerification();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [timerReady, setTimerReady] = useState(false);
  const live = useRef(false);
  const locked = useRef(false);
  const done = verification.status?.emailVerified === true;
  const wait = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    live.current = true;
    void verificationResender.deadline().then(value => { if (live.current) { setUntil(value); setTimerReady(true); } }).catch(() => { if (live.current) setError("Couldn't load the resend timer. Reopen this screen to retry."); });
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const subscription = AppState.addEventListener("change", state => { setNow(Date.now()); if (state !== "active") setCode(""); });
    return () => { live.current = false; clearInterval(timer); subscription.remove(); };
  }, []);
  const act = async (action: "verify" | "resend") => {
    if (locked.current) return;
    locked.current = true; setError(""); setNotice("");
    try {
      if (action === "verify") await verification.verify(code);
      else await verification.resend();
      if (live.current) { setCode(""); if (action === "resend") setNotice("A new code has been requested. Check your email and spam folder."); }
    } catch (caught) {
      if (live.current) setError(caught instanceof Error ? caught.message : "Couldn't complete the request. Please try again.");
    } finally {
      locked.current = false;
      try { const value = await verificationResender.deadline(); if (live.current) { setUntil(value); setNow(Date.now()); } } catch { /* Sending remains guarded by persistent storage. */ }
    }
  };
  const leave = async () => {
    if (!done && !isAuthenticated) return;
    try {
      await verification.dismiss();
      if (done && !isAuthenticated && setupIncomplete) router.replace(`/onboarding/${onboardingStage}` as never);
      else if (isAuthenticated) router.replace("/(tabs)");
      else router.replace("/auth?mode=login");
    } catch { setError("Couldn't save your preference. Please try again."); }
  };
  const signOut = async () => {
    try { await logout(); router.replace("/auth?mode=login"); }
    catch { setError("Couldn't sign out. Please try again."); }
  };
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, gap: 20, flexGrow: 1, justifyContent: "center" }}>
      <Text style={{ color: theme.accent, fontWeight: "700", letterSpacing: 2 }}>TALLYSPENDS</Text>
      <Text accessibilityRole="header" style={{ color: theme.textPrimary, fontSize: 32, fontWeight: "700" }}>{done ? "Email verified" : "Verify your email"}</Text>
      <Text style={{ color: theme.textSecondary, fontSize: 16, lineHeight: 24 }}>{done ? "Your email is confirmed. You're ready to continue." : "Enter the six-digit code we emailed you" + (verification.status?.email ? " at " + verification.status.email : "") + ". Codes expire after 30 minutes."}</Text>
      {!done && <>
        <TextInput accessibilityLabel="Six-digit email verification code" value={code} onChangeText={text => setCode(text.replace(/[^0-9]/g, "").slice(0, 6))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} editable={!verification.busy} placeholder="000000" placeholderTextColor={theme.textSecondary} style={{ padding: 20, borderRadius: 16, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, color: theme.textPrimary, fontSize: 26, letterSpacing: 8, textAlign: "center" }} />
        <Pressable accessibilityRole="button" disabled={verification.busy || code.length !== 6} onPress={() => void act("verify")} style={{ borderRadius: 16, padding: 18, alignItems: "center", backgroundColor: theme.accent, opacity: verification.busy || code.length !== 6 ? 0.5 : 1 }}>
          {verification.busy ? <ActivityIndicator color={theme.onAccent} /> : <Text style={{ color: theme.onAccent, fontWeight: "700" }}>Verify email</Text>}
        </Pressable>
        <Pressable accessibilityRole="button" disabled={verification.busy || wait > 0 || !timerReady} onPress={() => void act("resend")} style={{ padding: 14, alignItems: "center", opacity: verification.busy || wait > 0 || !timerReady ? 0.5 : 1 }}><Text style={{ color: theme.accent, fontWeight: "600" }}>{wait > 0 ? "Resend in " + wait + "s" : "Resend code"}</Text></Pressable>
      </>}
      {!!(error || verification.error) && <Text accessibilityRole="alert" style={{ color: theme.textPrimary }}>{error || verification.error}</Text>}
      {!!verification.error && <Pressable accessibilityRole="button" onPress={() => void verification.refresh()}><Text style={{ color: theme.accent }}>Check status again</Text></Pressable>}
      {!!notice && <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary }}>{notice}</Text>}
      {(done || isAuthenticated) && <Pressable accessibilityRole="button" disabled={verification.busy} onPress={() => void leave()} style={{ padding: 16, alignItems: "center" }}><Text style={{ color: theme.textSecondary }}>{done ? "Continue" : "I'll do this later"}</Text></Pressable>}
      {!isAuthenticated && <Pressable accessibilityRole="button" disabled={verification.busy} onPress={() => void signOut()} style={{ padding: 16, alignItems: "center" }}><Text style={{ color: theme.textSecondary }}>Sign out</Text></Pressable>}
    </ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;
}
