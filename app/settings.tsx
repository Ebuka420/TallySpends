import BackButton from "../components/BackButton";
import { SafeAreaView } from "react-native-safe-area-context";
import { useThemeTokens } from "../src/ThemeExperience";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import React from "react";
import {
    Alert,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
  } from "react-native";
import { useAppStore } from "../src/store";
import { getProfileSnapshot } from "../src/profile/repository";
import { queueTutorialReplay } from "../src/coach/tutorials";
const SETTINGS_ITEMS = [
  { id: "automatic-tracking", title: "Automatic tracking", subtitle: "Bank SMS consent and synchronization", icon: "chatbox-outline", route: "/automatic-tracking" },
  { id: "personalization", title: "Your goals", subtitle: "Update your preferences on this device", icon: "compass-outline", route: "/personalization" },
  {
    id: "login",
    title: "Login Settings",
    subtitle: "Manage sign-in, passcodes, and biometric access",
    icon: "person-outline",
    route: "/settings-login",
  },
  {
    id: "saving",
    title: "Saving Settings",
    subtitle: "Fine-tune goals, transfers, and savings habits",
    icon: "wallet-outline",
    route: "/settings-savings",
  },
  {
    id: "dashboard",
    title: "Dashboard Settings",
    subtitle: "Choose what shows up on your dashboard",
    icon: "grid-outline",
    route: "/settings-dashboard",
  },
  {
    id: "themes",
    title: "Themes",
    subtitle: "Switch between polished app looks",
    icon: "color-palette-outline",
    route: "/settings-themes",
  },
  {
    id: "security",
    title: "Security Center",
    subtitle: "Protect your data and privacy with more control",
    icon: "shield-checkmark-outline",
    route: "/settings-security",
  },
  {
    id: "about",
    title: "About",
    subtitle: "App version, credits, and support details",
    icon: "information-circle-outline",
    route: "/settings-about",
    hasVersion: true,
  },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { logout } = useAppStore();
  const theme = useThemeTokens();
  const styles = getStyles(theme);

  const handleLogout = () => {
    Alert.alert("Log out", "You’ll be returned to the sign-in flow.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out",
        style: "destructive",
        onPress: async () => {
          try {
            await logout();
            router.replace("/auth" as any);
          } catch {
            Alert.alert("Could not log out", "Please try again. Your device could not clear the saved session.");
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <View
        style={[styles.headerContainer, { backgroundColor: theme.background }]}
      >
        <BackButton color={theme.textPrimary} />
        <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollListContainer}
        showsVerticalScrollIndicator={false}
      >

        {SETTINGS_ITEMS.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[styles.menuCardRow, { backgroundColor: theme.surface }]}
            activeOpacity={0.9}
            onPress={() => router.push(item.route as any)}
          >
            <View
              style={[styles.iconCircleWrapper, { backgroundColor: theme.accentSoft }]}
            >
              <Ionicons name={item.icon as any} size={22} color={theme.accent} />
            </View>

            <View style={styles.textDetailsColumn}>
              <Text style={[styles.itemTitleText, { color: theme.textPrimary }]}>{item.title}</Text>
              <Text style={[styles.itemSubtitleText, { color: theme.textSecondary }]}>{item.subtitle}</Text>
            </View>

            <View style={styles.rightActionWrapper}>
              {item.hasVersion && (
                <Text style={[styles.versionText, { color: theme.textSecondary }]}>Version {Constants.expoConfig?.version || "Unknown"}</Text>
              )}
              <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
            </View>
          </TouchableOpacity>
        ))}

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Replay app tour"
          style={[styles.menuCardRow, { backgroundColor: theme.surface }]}
          activeOpacity={0.9}
          onPress={() => {
            const owner = getProfileSnapshot().scope;
            if (!owner) {
              Alert.alert("Sign in required", "Sign in before replaying the app tour.");
              return;
            }
            queueTutorialReplay(owner, "app");
            router.replace("/(tabs)" as never);
          }}
        >
          <View style={[styles.iconCircleWrapper, { backgroundColor: theme.accentSoft }]}>
            <Ionicons name="help-circle-outline" size={22} color={theme.accent} />
          </View>
          <View style={styles.textDetailsColumn}>
            <Text style={[styles.itemTitleText, { color: theme.textPrimary }]}>Replay app tour</Text>
            <Text style={[styles.itemSubtitleText, { color: theme.textSecondary }]}>Take a guided look around TallySpends</Text>
          </View>
          <View style={styles.rightActionWrapper}>
            <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionCard, styles.secondaryActionCard, { backgroundColor: theme.surface }]}
          activeOpacity={0.85}
          onPress={handleLogout}
        >
          <Ionicons name="log-out-outline" size={18} color={theme.accent} />
          <Text style={[styles.actionCardText, { color: theme.accent }]}>Log Out</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete account" onPress={() => router.push("/delete-account")}
          style={{ minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 12, gap: 4 }}>
          <Text style={{ color: theme.danger, fontSize: 13 }}>Delete account</Text>
          <Text style={{ color: theme.textSecondary, fontSize: 11 }}>Account closure and personal data</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const getStyles = (theme: import("../src/theme").ThemePalette) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.surfaceSoft,
  },
  headerContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    backgroundColor: theme.surfaceSoft,
  },
  headerTitle: { flexShrink: 1, textAlign: "center",
    fontSize: 20,
    fontWeight: "700",
    color: "#1C1C1E",
  },
  headerSpacer: {
    width: 32,
  },
  scrollListContainer: {
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
  menuCardRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: theme.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  iconCircleWrapper: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  textDetailsColumn: {
    flex: 1,
    paddingHorizontal: 14,
  },
  itemTitleText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1C1C1E",
    marginBottom: 4,
  },
  itemSubtitleText: {
    fontSize: 12,
    color: theme.textSecondary,
    lineHeight: 16,
  },
  rightActionWrapper: {
    flexDirection: "row",
    alignItems: "center",
  },
  versionText: {
    fontSize: 13,
    color: theme.textSecondary,
    marginRight: 8,
  },
  actionCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.surface,
    borderRadius: 16,
    paddingVertical: 15,
    marginTop: 8,
    shadowColor: theme.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  secondaryActionCard: {
    marginBottom: 12,
  },
  actionCardText: {
    marginLeft: 8,
    fontSize: 15,
    fontWeight: "600",
    color: theme.accent,
  },
});

