import BackButton from "../components/BackButton";
import { SafeAreaView } from "react-native-safe-area-context";
import Constants from "expo-constants";
import React from "react";
import { useAppStore } from "../src/store";
import {
    ScrollView,
  StyleSheet,
    Text,
    View,
} from "react-native";

import DynamicLogo from "../components/DynamicLogo";

export default function SettingsAboutScreen() {
  const { theme } = useAppStore();
  const styles = React.useMemo(() => getStyles(theme), [theme]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerContainer}>
        <BackButton color={theme.textPrimary} />
        <Text style={styles.headerTitle}>About</Text>
        <View style={styles.headerSpacer} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>

      <View style={styles.heroCard}>
        <DynamicLogo size={46} style={{ marginRight: 12 }} />
        <View style={styles.heroTextWrap}>
          <Text style={styles.heroTitle}>TallySpends</Text>

        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>App version</Text>
        <Text style={styles.cardValue}>{Constants.expoConfig?.version || "Unknown"}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Built for</Text>
        <Text style={styles.cardValue}>
          Smarter budgeting and mindful savings
        </Text>
      </View>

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
    heroCard: {
      flexDirection: "row",
      backgroundColor: theme.surface,
      borderRadius: 18,
      padding: 16,
      marginHorizontal: 20,
      marginBottom: 16,
      shadowColor: theme.shadow,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 10,
      elevation: 2,
    },
    heroTextWrap: { flex: 1 },
    heroTitle: { fontSize: 15, fontWeight: "700", color: theme.textPrimary, marginBottom: 4 },
    card: { backgroundColor: theme.surface, borderRadius: 16, padding: 16, marginHorizontal: 20, marginBottom: 12 },
    cardTitle: { fontSize: 14, fontWeight: "600", color: theme.textPrimary, marginBottom: 4 },
    cardValue: { fontSize: 13.5, color: theme.textSecondary },
  });
