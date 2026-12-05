import BackButton from "../components/BackButton";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Slider from "@react-native-community/slider";
import { TAB_BAR_HEIGHT, TAB_BAR_PADDING, TAB_SELECTION_SIZE, tabBarColors } from "../src/navigation/tabBarAppearance";
import type { ThemePalette } from "../src/theme";
import React, { useState } from "react";
import {
    Alert,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { useAppStore } from "../src/store";
import { savePreferences, usePreferences } from "../src/settings";

export default function SettingsDashboardScreen() {
  const { tabBarOpacity, setTabBarOpacity, theme } = useAppStore();
  const styles = React.useMemo(() => getStyles(theme), [theme]);
  const [showInsights, setShowInsights] = useState(true);
  const [showBudgets, setShowBudgets] = useState(true);
  const [showSavings, setShowSavings] = useState(true);
  const [autoAdjustLayout, setAutoAdjustLayout] = useState(true);
  const [curvedTabBar, setCurvedTabBar] = useState(true);
  const [tabBarShade, setTabBarShade] = useState(1);
  const [shadeSaving, setShadeSaving] = useState(false);
  const [previewOpacity, setPreviewOpacity] = useState(tabBarOpacity);
  React.useEffect(() => setPreviewOpacity(tabBarOpacity), [tabBarOpacity]);
  const [isTransparencyExpanded, setIsTransparencyExpanded] = useState(false);
  const preferences = usePreferences();
  const [saving, setSaving] = useState(false);
  const savingRef = React.useRef(false);
  React.useEffect(() => {
    if (!preferences.loaded) return;
    setShowInsights(preferences.values.showInsights);
    setShowBudgets(preferences.values.showBudgets);
    setShowSavings(preferences.values.showSavings);
    setAutoAdjustLayout(preferences.values.autoAdjustLayout);
    setCurvedTabBar(preferences.values.curvedTabBar);
    setTabBarShade(preferences.values.tabBarShade);
  }, [preferences.loaded]);
  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await savePreferences({ showInsights, showBudgets, showSavings, autoAdjustLayout, curvedTabBar });
      Alert.alert("Saved", "Dashboard preferences updated.");
    } catch {
      Alert.alert("Could not save", "Your dashboard settings could not be saved. Please try again.");
    } finally { savingRef.current = false; setSaving(false); }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerContainer}>
        <BackButton color={theme.textPrimary} />
        <Text style={styles.headerTitle}>Dashboard Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >


        {[
          {
            title: "Insights cards",
            subtitle: "Show spending trends and smart summaries",
            value: showInsights,
            onChange: setShowInsights,
          },
          {
            title: "Budgets panel",
            subtitle: "Show budget health and category limits",
            value: showBudgets,
            onChange: setShowBudgets,
          },
          {
            title: "Savings highlights",
            subtitle: "Surface savings goals and progress",
            value: showSavings,
            onChange: setShowSavings,
          },
          {
            title: "Auto-adjust layout",
            subtitle:
              "Show sections with the most active plans first",
            value: autoAdjustLayout,
            onChange: setAutoAdjustLayout,
          },
        ].map((item) => (
          <View key={item.title} style={styles.card}>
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
          </View>
        ))}

        <View style={styles.controlCard}>
          <View style={styles.controlHeader}>
            <View style={styles.cardTextWrap}>
              <Text style={styles.cardTitle}>Navigation colour depth</Text>
              <Text style={styles.cardSubtitle}>Adjust the depth of your selected theme colour.</Text>
            </View>
            <View style={styles.opacityBadge}>
              <Text style={styles.opacityBadgeText}>{Math.round(tabBarShade * 100)}%</Text>
            </View>
          </View>
          <View style={{ marginTop: 20, marginBottom: 12 }}>
            <NavigationPreview theme={theme} shade={tabBarShade} curved={curvedTabBar} opacity={previewOpacity} />
          </View>
          <Slider accessibilityLabel="Navigation theme colour, soft to deep"
            disabled={!preferences.loaded || saving || shadeSaving}
            minimumValue={0} maximumValue={1} step={0.01} value={tabBarShade}
            onValueChange={setTabBarShade}
            onSlidingComplete={async value => {
              setTabBarShade(value);
              setShadeSaving(true);
              try { await savePreferences({ tabBarShade: value }); }
              catch {
                setTabBarShade(preferences.values.tabBarShade);
                Alert.alert("Could not save navigation colour", "Please try again.");
              } finally { setShadeSaving(false); }
            }}
            minimumTrackTintColor={theme.accent} maximumTrackTintColor={theme.accentSoft} thumbTintColor={theme.accent} />
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {["Soft", "Medium", "Deep"].map(label => <Text key={label} style={styles.cardSubtitle}>{label}</Text>)}
          </View>
        </View>

        <View style={styles.controlCard}>
          <Text style={styles.cardTitle}>Navigation shape</Text>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 16 }}>
            {([true, false] as const).map(curved => (
              <TouchableOpacity key={String(curved)} accessibilityRole="radio"
                accessibilityLabel={curved ? "Curved navigation" : "Rectangular navigation"}
                accessibilityState={{ checked: curvedTabBar === curved, disabled: !preferences.loaded || saving }}
                disabled={!preferences.loaded || saving} onPress={() => setCurvedTabBar(curved)}
                style={{ flex: 1, gap: 12, padding: 12, borderRadius: 14, borderWidth: 1,
                  borderColor: curvedTabBar === curved ? theme.accent : theme.border,
                  backgroundColor: curvedTabBar === curved ? theme.accentSoft : theme.background }}>
                <NavigationPreview theme={theme} shade={tabBarShade} curved={curved} opacity={previewOpacity} compact />
                <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: "600", textAlign: "center" }}>{curved ? "Curved" : "Rectangular"}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.controlCard}>
          <TouchableOpacity
            style={styles.controlHeader}
            activeOpacity={0.85}
            onPress={() => setIsTransparencyExpanded((value) => !value)}
          >
            <View style={styles.cardTextWrap}>
              <Text style={styles.cardTitle}>Tab bar transparency</Text>
            </View>
            <View style={styles.controlMeta}>
              <View style={styles.opacityBadge}>
                <Text style={styles.opacityBadgeText}>
                  {Math.round(previewOpacity * 100)}%
                </Text>
              </View>
              <Ionicons
                name={isTransparencyExpanded ? "chevron-up" : "chevron-down"}
                size={18}
                color={theme.textSecondary}
              />
            </View>
          </TouchableOpacity>

          {isTransparencyExpanded && (
            <>
              <View style={{ marginTop: 20, marginBottom: 16 }}>
                <NavigationPreview theme={theme} shade={tabBarShade} curved={curvedTabBar} opacity={previewOpacity} />
              </View>

              <Slider
                minimumValue={0}
                maximumValue={1}
                step={0.01}
                accessibilityLabel="Navigation bar opacity"
                value={previewOpacity}
                onValueChange={setPreviewOpacity}
                onSlidingComplete={(value) => { void setTabBarOpacity(value).catch(() => { setPreviewOpacity(tabBarOpacity); Alert.alert("Could not save transparency", "Please try again."); }); }}
                minimumTrackTintColor={theme.accent}
                maximumTrackTintColor={theme.accentSoft}
                thumbTintColor={theme.surface}
              />
            </>
          )}
        </View>

        {preferences.error && <Text style={styles.heroSubtitle}>{preferences.error}</Text>}
        <TouchableOpacity
          style={styles.primaryAction}
          disabled={!preferences.loaded || saving}
          onPress={save}
        >
          <Text style={styles.primaryActionText}>{saving ? "Saving…" : "Save Changes"}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function NavigationPreview({ theme, shade, curved, opacity, compact = false }: {
  theme: ThemePalette; shade: number; curved: boolean; opacity: number; compact?: boolean;
}) {
  const colors = tabBarColors(theme, shade, opacity);
  const [width, setWidth] = useState(288);
  const size = compact ? 28 : Math.min(TAB_SELECTION_SIZE, (width - TAB_BAR_PADDING * 2) / 5);
  const height = compact ? 36 : TAB_BAR_HEIGHT;
  const icons: React.ComponentProps<typeof Ionicons>["name"][] = compact
    ? ["home-outline", "wallet-outline", "ellipsis-horizontal"]
    : ["home-outline", "document-text-outline", "wallet-outline", "bar-chart-outline", "ellipsis-horizontal"];
  return <View accessible accessibilityLabel="Navigation colour preview" onLayout={event => setWidth(event.nativeEvent.layout.width)}
    style={{ height, width: "100%", maxWidth: 288, alignSelf: "center", borderRadius: curved ? height / 2 : compact ? 12 : 18, backgroundColor: colors.background, paddingHorizontal: TAB_BAR_PADDING, flexDirection: "row", alignItems: "center" }}>
    {icons.map((icon, index) => <View key={icon} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: index === 0 ? colors.selection : "transparent", alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={compact ? 16 : 22} color={index === 0 ? colors.active : colors.inactive} />
      </View>
    </View>)}
  </View>;
}

const getStyles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    scrollView: { flex: 1 },
    scrollContent: { paddingBottom: 32 },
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
    heroSubtitle: { fontSize: 12.5, color: theme.textSecondary, lineHeight: 18 },
    card: { flexDirection: "row", alignItems: "center", backgroundColor: theme.surface, borderRadius: 16, padding: 16, marginHorizontal: 20, marginBottom: 12 },
    controlCard: { backgroundColor: theme.surface, borderRadius: 18, padding: 16, marginHorizontal: 20, marginBottom: 12 },
    controlHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 2 },
    controlMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
    opacityBadge: { backgroundColor: theme.accentSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
    opacityBadgeText: { color: theme.accent, fontSize: 12, fontWeight: "700" },
    cardTextWrap: { flex: 1 },
    cardTitle: { fontSize: 15, fontWeight: "600", color: theme.textPrimary },
    cardSubtitle: { fontSize: 12.5, color: theme.textSecondary, marginTop: 4 },
    primaryAction: { backgroundColor: theme.accent, paddingVertical: 14, borderRadius: 14, marginHorizontal: 20, marginTop: 12, alignItems: "center" },
    primaryActionText: { color: theme.surface, fontWeight: "700" },
  });
