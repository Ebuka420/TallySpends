import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { ONBOARDING_THEME as theme } from "../../src/onboarding/brand";
import { selectionFeedback } from "../../src/feedback/selection";
import { useReducedMotion } from "../AuthBackdrop";
import BrandMark from "../BrandMark";
import OnboardingReveal from "../OnboardingReveal";

function useCompactLayout() {
  const { height } = useSafeAreaFrame();
  const { top, bottom } = useSafeAreaInsets();
  return height - top - bottom < 720;
}

export default function SetupFrame({ step, eyebrow, title, description, children, button, onContinue, disabled = false, busy = false, error, onBack, onSkip, totalSteps = 5 }: {
  step: number; totalSteps?: number; eyebrow?: string; title: string; description: string; children?: ReactNode;
  button: string; onContinue: () => void; disabled?: boolean; busy?: boolean; error?: string; onBack?: () => void; onSkip?: () => void;
}) {
  const compact = useCompactLayout();
  return <SafeAreaView style={[s.screen, compact && { padding: 8 }]}>
    <StatusBar style="dark" />
    <View style={s.panel}>
      <View style={[s.header, compact && { paddingTop: 12, paddingBottom: 6 }]}>
        <View style={s.progress} accessibilityLabel={`Account setup, step ${step} of ${totalSteps}`}>
          {Array.from({ length: totalSteps }, (_, index) => <View key={index} style={[s.segment, { backgroundColor: index < step ? theme.accent : theme.border }]} />)}
        </View>
        <BrandMark size={27} palette={theme} />
      </View>
      <ScrollView contentContainerStyle={[s.content, compact && { paddingTop: 6, paddingBottom: 8, paddingHorizontal: 16 }]} keyboardShouldPersistTaps="handled">
        {eyebrow && <OnboardingReveal order={0}><Text style={s.eyebrow}>{eyebrow}</Text></OnboardingReveal>}
        <OnboardingReveal order={1}><Text accessibilityRole="header" style={s.title}>{title}</Text></OnboardingReveal>
        <OnboardingReveal order={2}><Text style={s.description}>{description}</Text></OnboardingReveal>
        <View style={[s.options, compact && { marginTop: 16, gap: 7 }]}>{children}</View>
      </ScrollView>
      <View style={[s.footer, compact && { paddingTop: 8, paddingBottom: 4, paddingHorizontal: 16 }]}>
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onContinue}
          style={({ pressed }) => [s.button, { opacity: disabled || busy ? .5 : pressed ? .85 : 1 }]}>
          {busy && <ActivityIndicator color={theme.onAccent} />}<Text style={s.buttonText}>{button}</Text>
        </Pressable>
        {onBack && <Pressable accessibilityRole="button" disabled={busy} onPress={onBack} style={s.back}><Text style={s.backText}>Previous step</Text></Pressable>}
        {onSkip && <Pressable accessibilityRole="button" disabled={busy} onPress={onSkip} style={s.skip}><Text style={s.skipText}>Skip for now</Text></Pressable>}
      </View>
    </View>
  </SafeAreaView>;
}

export function SetupOption({ title, subtitle, icon, selected, disabled, onPress, multiple = false }: {
  title: string; subtitle?: string; icon: keyof typeof Ionicons.glyphMap; selected: boolean; disabled?: boolean; onPress: () => void; multiple?: boolean;
}) {
  const compact = useCompactLayout();
  const reduced = useReducedMotion() !== false;
  const selection = useSharedValue(selected ? 1 : 0);
  useEffect(() => { selection.value = withTiming(selected ? 1 : 0, { duration: reduced ? 0 : 180 }); }, [selected, reduced, selection]);
  const style = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(selection.value, [0, 1], [theme.surfaceSoft, theme.accent]) }));
  return <Pressable accessibilityLabel={subtitle ? title + ". " + subtitle : title} accessibilityRole={multiple ? "checkbox" : "radio"} accessibilityState={{ checked: selected, disabled }} disabled={disabled}
    onPress={() => { selectionFeedback(); onPress(); }} style={({ pressed }) => ({ opacity: pressed ? .85 : 1 })}>
    <Animated.View style={[s.option, multiple && { minHeight: 78, paddingVertical: 13 }, compact && { minHeight: multiple ? 65 : 78, paddingVertical: 9, paddingHorizontal: 15 }, style]}>
      <View style={{ flex: 1, gap: 6 }}><Text style={[s.optionTitle, { color: selected ? theme.onAccent : theme.accent }]}>{title}</Text>
        {!!subtitle && <Text style={[s.optionSubtitle, { color: selected ? theme.accentSoft : theme.textSecondary }]}>{subtitle}</Text>}</View>
      <View style={s.optionIcon}><Ionicons name={icon} size={25} color={selected ? theme.onAccent : theme.accent} />
        {selected && <View style={s.check}><Ionicons name="checkmark" size={10} color={theme.accent} /></View>}
      </View>
    </Animated.View>
  </Pressable>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background, padding: 14 },
  panel: { flex: 1, width: "100%", maxWidth: 500, alignSelf: "center", backgroundColor: theme.surface, borderRadius: 30, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 22, paddingBottom: 16 },
  progress: { flexDirection: "row", gap: 5, width: 130 }, segment: { height: 4, flex: 1, borderRadius: 3 },
  content: { flexGrow: 1, paddingHorizontal: 22, justifyContent: "center", paddingTop: 16, paddingBottom: 26 },
  eyebrow: { color: theme.textSecondary, fontSize: 9, fontWeight: "600", letterSpacing: 1.8, textAlign: "center", marginBottom: 12 },
  title: { color: theme.accent, fontSize: 26, lineHeight: 33, letterSpacing: -.8, fontWeight: "600", textAlign: "center" },
  description: { color: theme.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 9, textAlign: "center", maxWidth: 300, alignSelf: "center" },
  options: { gap: 10, marginTop: 26 },
  option: { flexDirection: "row", alignItems: "center", gap: 16, borderRadius: 15, paddingHorizontal: 19, paddingVertical: 16, minHeight: 88 },
  optionIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  optionTitle: { fontSize: 16, fontWeight: "500", letterSpacing: -.3 }, optionSubtitle: { fontSize: 12, lineHeight: 17 },
  check: { position: "absolute", right: -4, bottom: -4, width: 16, height: 16, borderRadius: 8, backgroundColor: theme.accentSoft, alignItems: "center", justifyContent: "center" },
  footer: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 18 },
  button: { minHeight: 56, borderRadius: 14, backgroundColor: theme.accent, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, padding: 16 },
  buttonText: { color: theme.onAccent, fontSize: 14, fontWeight: "600" },
  back: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 6 }, backText: { color: theme.textPrimary, fontSize: 13 },
  skip: { minHeight: 44, alignItems: "center", justifyContent: "center" }, skipText: { color: theme.textSecondary, fontSize: 13 },
  error: { color: theme.danger, fontSize: 12, lineHeight: 18, marginBottom: 12 },
});
