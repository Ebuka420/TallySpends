import BackButton from "../components/BackButton";
import { SafeAreaView } from "react-native-safe-area-context";
import React, { useState } from "react";
import {
    Alert,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    View,
} from "react-native";
import { useAppStore } from "../src/store";
import { savePreferences, usePreferences } from "../src/settings";

export default function SettingsSecurityScreen() {
  const { theme } = useAppStore();
  const styles = React.useMemo(() => getStyles(theme), [theme]);
  const [privateMode, setPrivateMode] = useState(false);
  const deviceTrust = false;
  const screenLockTips = false;
  const secureScreenshots = false;
  const preferences = usePreferences();
  const [saving, setSaving] = useState(false);
  const savingRef = React.useRef(false);
  React.useEffect(() => {
    if (preferences.loaded) setPrivateMode(preferences.values.privateMode);
  }, [preferences.loaded]);
  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await savePreferences({ privateMode });
      Alert.alert("Saved", "Privacy settings updated.");
    } catch {
      Alert.alert("Could not save", "Your privacy setting could not be saved. Please try again.");
    } finally { savingRef.current = false; setSaving(false); }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerContainer}>
        <BackButton color={theme.textPrimary} />
        <Text style={styles.headerTitle}>Security Center</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >


        {[
          {
            title: "Private mode",
            subtitle: "Hide sensitive balances from quick preview cards.",
            value: privateMode,
            onChange: setPrivateMode,
          },
          {
            title: "Trusted devices",
            subtitle: "Keep your signed-in devices secure and trusted.",
            value: deviceTrust,
            onChange: () => Alert.alert("Trusted devices unavailable", "The backend does not yet expose device sessions or device revocation. This setting cannot enable protection yet."),
          },
          {
            title: "Lock reminders",
            subtitle: "Get a gentle nudge when your app should be re-secured.",
            value: screenLockTips,
            onChange: () => Alert.alert("App lock required", "Lock reminders need the app-lock setup first. This setting has not been enabled."),
          },
          {
            title: "Secure screenshots",
            subtitle:
              "Prevent sensitive content from being captured in previews.",
            value: secureScreenshots,
            onChange: () => Alert.alert("Screen protection setup required", "Screen protection needs its native module and platform-specific setup. This setting has not been enabled."),
          },
        ].map((item) => (
          <Pressable
            key={item.title}
            style={({ pressed }) => [
              styles.card,
              pressed && styles.cardPressed,
            ]}
          >
            <View style={styles.cardTextWrap}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardSubtitle}>{item.subtitle}</Text>
            </View>
            <Switch
              disabled={!preferences.loaded || saving}
              value={item.value}
              onValueChange={item.onChange}
              thumbColor={theme.surface}
              trackColor={{ false: theme.border, true: theme.accent }}
            />
          </Pressable>
        ))}

        {preferences.error && <Text style={styles.heroSubtitle}>{preferences.error}</Text>}
        <Pressable
          style={({ pressed }) => [
            styles.primaryAction,
            pressed && styles.primaryActionPressed,
          ]}
          disabled={!preferences.loaded || saving}
          onPress={save}
        >
          <Text style={styles.primaryActionText}>{saving ? "Saving…" : "Save Changes"}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
const getStyles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    headerContainer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 16,
    },
    headerTitle: { flexShrink: 1, textAlign: "center", fontSize: 20, fontWeight: "700", color: theme.textPrimary },
    headerSpacer: { width: 32 },
    scrollContent: { paddingBottom: 28, paddingHorizontal: 20 },
    heroSubtitle: { fontSize: 12.5, color: theme.textSecondary, lineHeight: 18 },
    card: { flexDirection: "row", alignItems: "center", backgroundColor: theme.surface, borderRadius: 16, padding: 16, marginBottom: 12 },
    cardPressed: { opacity: 0.9, transform: [{ scale: 0.995 }] },
    cardTextWrap: { flex: 1 },
    cardTitle: { fontSize: 15, fontWeight: "600", color: theme.textPrimary },
    cardSubtitle: { fontSize: 12.5, color: theme.textSecondary, marginTop: 4 },
    primaryAction: { backgroundColor: theme.accent, paddingVertical: 14, borderRadius: 14, marginTop: 10, alignItems: "center" },
    primaryActionPressed: { opacity: 0.9, transform: [{ scale: 0.995 }] },
    primaryActionText: { color: theme.surface, fontWeight: "700" },
  });
