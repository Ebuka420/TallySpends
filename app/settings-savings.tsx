import BackButton from "../components/BackButton";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useAppStore } from "../src/store";


export default function SettingsSavingsScreen() {
  const router = useRouter();
  const { theme } = useAppStore();
  const styles = React.useMemo(() => getStyles(theme), [theme]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerContainer}>
        <BackButton color={theme.textPrimary} />
        <Text style={styles.headerTitle}>Saving Settings</Text>
        <View style={styles.headerSpacer} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>



      {[
        {
          id: "auto",
          title: "Auto-save from income",
          subtitle: "Automatic transfers are not available yet.",
        },
        {
          id: "round",
          title: "Round-up savings",
          subtitle: "Purchase round-ups are not available yet.",
        },
        {
          id: "alerts",
          title: "Goal reminders",
          subtitle: "Scheduled goal reminders are not available yet.",
        },
      ].map((item) => (
        <View key={item.id} style={styles.card}>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Text style={styles.cardSubtitle}>{item.subtitle}</Text>
          </View>
          <Text style={{ color: theme.textSecondary, fontSize: 11 }}>Unavailable</Text>
        </View>
      ))}

      <TouchableOpacity
        style={styles.primaryAction}
        onPress={() => router.push("/savings-lock")}
      >
        <Text style={styles.primaryActionText}>View savings goals</Text>
      </TouchableOpacity>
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
    card: { flexDirection: "row", alignItems: "center", backgroundColor: theme.surface, borderRadius: 16, padding: 16, marginHorizontal: 20, marginBottom: 12 },
    cardTextWrap: { flex: 1 },
    cardTitle: { fontSize: 15, fontWeight: "600", color: theme.textPrimary },
    cardSubtitle: { fontSize: 12.5, color: theme.textSecondary, marginTop: 4 },
    primaryAction: { backgroundColor: theme.accent, paddingVertical: 14, borderRadius: 14, marginHorizontal: 20, marginTop: 12, alignItems: "center" },
    primaryActionText: { color: theme.surface, fontWeight: "700" },
  });
