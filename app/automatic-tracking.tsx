import { BudgetButton } from "../components/BudgetUI";
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, PermissionsAndroid, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import BackButton from "../components/BackButton";
import { smsQueueStatus, smsReaderAvailable } from "../modules/tally-sms-reader";
import { createBankRequest } from "../src/banking/backend";
import { getProfileSnapshot } from "../src/profile/repository";
import { useAppStore } from "../src/store";
import { cancelSmsSync, disableSmsTracking, enableSmsTracking, getSmsTrackingState, syncBankAlerts } from "../src/transactions/smsSync";

export default function AutomaticTrackingScreen() {
  const { theme, token, refreshToken, login, refreshTransactions } = useAppStore();
  const owner = getProfileSnapshot().scope || "";
  const alive = useRef(true), lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [permission, setPermission] = useState(false);
  const [cleanup, setCleanup] = useState(false);
  const [senders, setSenders] = useState("");
  const [pending, setPending] = useState<number | null>(null);
  const [dropped, setDropped] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);
  const supported = Platform.OS === "android" && smsReaderAvailable();
  const refresh = useCallback(async () => {
    const state = await getSmsTrackingState(owner);
    if (!alive.current || getProfileSnapshot().scope !== owner) return;
    setEnabled(state.enabled); setPermission(state.permission); setCleanup(state.cleanupRequired);
    setResult(state.result); setLastSuccess(state.lastSuccess);
    if (state.enabled) { setSenders(state.senders.join("\n")); setConsent(true); }
    try { const status = await smsQueueStatus(); if (alive.current) { setPending(status.pending); setDropped(status.notQueued); } }
    catch { if (alive.current) { setPending(null); setError("Couldn't read the encrypted queue. Retry or turn tracking off to clear it."); } }
  }, [owner]);
  useEffect(() => {
    alive.current = true;
    void Promise.resolve().then(refresh).catch(() => setError("Couldn't read SMS settings. Please retry."));
    const sub = AppState.addEventListener("change", state => { if (state === "active") void refresh().catch(() => {}); });
    return () => { alive.current = false; sub.remove(); cancelSmsSync(); };
  }, [refresh]);
  const run = async (action: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    try { await action(); await refresh(); }
    catch (failure) { if (alive.current) setError(failure instanceof Error ? failure.message : "Couldn't update SMS tracking. Please retry."); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const enable = () => run(async () => {
    if (!consent) throw new Error("Accept the disclosure before enabling SMS tracking.");
    if (!supported) throw new Error("Install the updated Android build to use automatic tracking.");
    if (!senders.trim()) throw new Error("Enter the exact sender names used by your bank alerts.");
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS, {
      title: "Allow bank alert import?", message: "Receive new bank transaction alerts from your chosen senders. Eligible message text is encrypted on this device and uploaded to your TallySpends account. Existing texts are never read.", buttonPositive: "Continue", buttonNegative: "Not now",
    });
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) { setPermission(false); throw new Error("SMS access was not granted. Tracking remains off."); }
    if (!alive.current || getProfileSnapshot().scope !== owner) return;
    await enableSmsTracking(owner, senders.split(/\r?\n/));
  });
  const disable = async () => {
    // Withdrawal must work even while an import is running.
    cancelSmsSync(); setEnabled(false); setConsent(false); setError(null);
    try { await disableSmsTracking(); await refresh(); setSenders(""); setResult("Tracking is off and queued alerts have been cleared."); }
    catch { setCleanup(true); setError("Tracking cleanup was not confirmed. Retry turning it off; you can also revoke SMS access in Android settings."); }
  };
  const sync = () => run(() => syncBankAlerts(owner, signal => createBankRequest({ token, refreshToken,
    saveTokens: async (next, nextRefresh) => { if (getProfileSnapshot().scope !== owner) throw new Error("Account changed"); await login(next, nextRefresh); } }, signal), signal => refreshTransactions(true, signal)));
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 20 }}><BackButton color={theme.textPrimary} /><Text style={{ fontSize: 21, fontWeight: "800", color: theme.textPrimary }}>Automatic tracking</Text></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 18 }}>
      <Text style={{ color: theme.textPrimary, fontWeight: "700" }}>{enabled ? "Tracking enabled" : "Tracking off"}</Text>
      <Text style={{ color: theme.textSecondary }}>SMS permission: {permission ? "Allowed" : "Not allowed"}{!supported ? " · Requires the updated Android app" : ""}</Text>
      <Text style={{ color: theme.textSecondary }}>Last successful sync: {lastSuccess ? new Date(lastSuccess).toLocaleString() : "Not yet"}</Text>
      <Text style={{ color: theme.textSecondary }}>Pending alerts: {pending ?? "Unavailable"}{dropped ? ` · ${dropped} alerts could not be queued or expired` : ""}</Text>
      <Text style={{ color: theme.textSecondary, lineHeight: 21 }}>Only new debit and credit alerts from your chosen senders are eligible. Existing messages are never read. OTPs and unrelated messages are discarded locally. Eligible message text is encrypted on this device and uploaded to your signed-in account while the app is open and unlocked.</Text>
      <Text style={{ color: theme.textSecondary, lineHeight: 21 }}>Alerts older than seven days are discarded when the queue is next processed. Turning tracking off clears queued alerts. It cannot recall alerts already received by the server.</Text>
      <Text style={{ color: theme.textPrimary, fontWeight: "700" }}>Bank sender names or short codes</Text>
      <TextInput accessibilityLabel="Allowed bank SMS senders" multiline value={senders} onChangeText={setSenders} editable={!enabled && !busy} placeholder="One exact sender per line" placeholderTextColor={theme.textSecondary} autoCapitalize="none" style={{ minHeight: 90, padding: 12, borderWidth: 1, borderColor: theme.border, borderRadius: 12, color: theme.textPrimary, textAlignVertical: "top" }} />
      <Pressable disabled={enabled || busy} accessibilityRole="checkbox" accessibilityState={{ checked: consent, disabled: enabled || busy }} onPress={() => setConsent(!consent)} style={{ flexDirection: "row", gap: 10, paddingVertical: 10 }}><Ionicons name={consent ? "checkbox" : "square-outline"} size={24} color={theme.accent} /><Text style={{ flex: 1, color: theme.textSecondary, lineHeight: 21 }}>I agree to receive, temporarily store encrypted, and upload eligible bank alerts to this TallySpends account. I can withdraw consent at any time.</Text></Pressable>
      {!enabled && <BudgetButton theme={theme} title={busy ? "Please wait..." : "Enable tracking"} onPress={enable} disabled={busy || !consent || !supported} />}
      {enabled && <BudgetButton theme={theme} title={busy ? "Synchronizing..." : "Sync now"} onPress={sync} disabled={busy || !permission} />}
      {(enabled || cleanup || pending !== 0) && <BudgetButton theme={theme} title={cleanup ? "Retry turning off and clearing alerts" : "Turn off and clear alerts"} onPress={() => void disable()} secondary />}
      <BudgetButton theme={theme} title="Refresh status" onPress={() => void run(refresh)} disabled={busy} secondary />
      {!!error && <Text accessibilityRole="alert" style={{ color: theme.danger, lineHeight: 21 }}>{error}</Text>}
      {!!result && <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary, lineHeight: 21 }}>{result}</Text>}
    </ScrollView>
  </SafeAreaView>;
}
