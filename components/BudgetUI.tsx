import ScrollingDatePicker from "./ScrollingDatePicker";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextInputProps,
  type ViewStyle,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { localDate, minor, money } from "../src/budget/ledger";
import type { ThemePalette } from "../src/theme";
import Motion, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useReducedMotion } from "./AuthBackdrop";
import BackButton from "./BackButton";
const MotionPressable = Motion.createAnimatedComponent(Pressable);

export function BudgetButton({
  title,
  onPress,
  theme,
  disabled,
  secondary = false,
  pill = false,
}: {
  title: string;
  onPress: () => void;
  theme: ThemePalette;
  disabled?: boolean;
  secondary?: boolean;
  pill?: boolean;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: reduced !== false ? 1 : scale.value }] }));
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => { if (reduced === false) scale.set(withTiming(1 - theme.identity.motion.distance / 600, { duration: 90 })); }}
      onPressOut={() => { scale.set(reduced !== false ? 1 : withSpring(1, { damping: theme.identity.motion.damping, stiffness: theme.identity.motion.stiffness })); }}
      style={[
        ui.button,
        animated,
        {
          backgroundColor: secondary ? theme.accentSoft : theme.accent,
          opacity: disabled ? 0.4 : 1,
          borderRadius: pill ? 30 : 16,
        },
      ]}
    >
      <Text
        style={{
          color: secondary ? theme.accent : theme.onAccent,
          fontWeight: "700",
          fontSize: 15,
        }}
      >
        {title}
      </Text>
    </MotionPressable>
  );
}
export function BudgetFrame({
  title,
  theme,
  children,
  action,
  backTo,
  backLabel,
  onBack,
  backDisabled = false,
  contentKey,
}: {
  title: string;
  theme: ThemePalette;
  children: React.ReactNode;
  action?: React.ReactNode;
  backTo?: Href;
  backLabel?: string;
  onBack?: () => void;
  backDisabled?: boolean;
  contentKey?: string;
}) {
  const router = useRouter();
  useFocusEffect(useCallback(() => {
    if (!onBack && !backDisabled) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!backDisabled) onBack?.();
      return true;
    });
    return () => subscription.remove();
  }, [onBack, backDisabled]));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={ui.header}>
        <View style={{ borderRadius: 14, backgroundColor: theme.surface }}>
        <BackButton color={theme.textPrimary} disabled={backDisabled}
          onPress={onBack ?? (() =>
            backTo
              ? router.dismissTo(backTo)
              : router.canGoBack()
                ? router.back()
                : router.replace("/(tabs)")
          )}
        />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          {backLabel && <Text style={{ color: theme.accent, fontSize: 11, fontWeight: '600' }}>Back to {backLabel}</Text>}
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            style={[ui.heading, { color: theme.textPrimary }]}
          >
            {title}
          </Text>
        </View>
        {action}
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView key={contentKey}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={ui.content}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function BudgetCard({
  theme,
  children,
  soft = false,
}: {
  theme: ThemePalette;
  children: React.ReactNode;
  soft?: boolean;
}) {
  return (
    <View
      style={[
        ui.card,
        {
          backgroundColor: soft ? theme.accentSoft : theme.surface,
          borderColor: theme.border,
        },
      ]}
    >
      {children}
    </View>
  );
}
export function BudgetCopy({
  children,
  theme,
  error = false,
}: {
  children: React.ReactNode;
  theme: ThemePalette;
  error?: boolean;
}) {
  return (
    <Text
      accessibilityLiveRegion={error ? "polite" : "none"}
      style={[ui.copy, { color: error ? theme.danger : theme.textSecondary }]}
    >
      {children}
    </Text>
  );
}
export function BudgetLoading({
  theme,
  error,
  retry,
}: {
  theme: ThemePalette;
  error: string | null;
  retry: () => void;
}) {
  return (
    <BudgetCard theme={theme}>
      {error ? (
        <>
          <BudgetCopy theme={theme} error>
            {error}
          </BudgetCopy>
          <BudgetButton theme={theme} title="Try again" onPress={retry} />
        </>
      ) : (
        <>
          <ActivityIndicator color={theme.accent} />
          <BudgetCopy theme={theme}>Loading your plans…</BudgetCopy>
        </>
      )}
    </BudgetCard>
  );
}
export function BudgetAmount({
  amount,
  theme,
}: {
  amount: number;
  theme: ThemePalette;
}) {
  const [fade] = useState(() => new Animated.Value(1));
  useEffect(() => {
    fade.setValue(0.45);
    Animated.timing(fade, {
      toValue: 1,
      duration: 230,
      useNativeDriver: true,
    }).start();
  }, [amount, fade]);
  return (
    <Animated.Text
      adjustsFontSizeToFit
      numberOfLines={1}
      style={[ui.amount, { color: theme.textPrimary, opacity: fade }]}
    >
      {money(amount)}
    </Animated.Text>
  );
}
export function AmountPad({
  visible,
  value,
  onChange,
  onClose,
  onDone,
  theme,
  title,
  available,
  accessory,
  limitLabel = "Available",
  allowEmpty = false,
  doneDisabled = false,
  amountSuffix,
}: {
  visible: boolean;
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  onDone: () => void;
  theme: ThemePalette;
  title: string;
  available?: number;
  accessory?: React.ReactNode;
  limitLabel?: string;
  allowEmpty?: boolean;
  doneDisabled?: boolean;
  amountSuffix?: string;
}) {
  const press = (key: string) => {
    if (key === "delete") return onChange(value.slice(0, -1));
    const next = key === "." && !value ? "0." : value + key;
    if (/^\d{0,10}(\.\d{0,2})?$/.test(next))
      onChange(next.replace(/^0+(?=\d)/, ""));
  };
  let amountMinor = 0;
  try {
    amountMinor = minor(value);
  } catch {}
  const overLimit = available !== undefined && amountMinor > available;
  const valid = !doneDisabled && ((amountMinor > 0 && !overLimit) || (allowEmpty && value === ""));
  const [whole = "", fraction] = value.split(".");
  const displayed = `${whole ? Number(whole).toLocaleString("en-NG") : "0"}${fraction !== undefined ? `.${fraction}` : ""}`;
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen"
      statusBarTranslucent navigationBarTranslucent onShow={Keyboard.dismiss} onRequestClose={onClose}>
      <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.surface }}>
        <View style={ui.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close keypad"
            hitSlop={8}
            onPress={onClose}
            style={[ui.back, { backgroundColor: theme.surfaceSoft }]}
          >
            <Ionicons name="arrow-back" size={22} color={theme.textPrimary} />
          </Pressable>
          <Text
            style={[
              ui.heading,
              {
                color: theme.textPrimary,
                flex: 1,
                textAlign: "center",
                fontSize: 18,
              },
            ]}
          >
            {title}
          </Text>
          <View style={{ width: 44 }} />
        </View>
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={ui.padContent}
        >
          <View style={ui.padDisplay}>
            <Text
              accessibilityLabel={`Amount ${value || "0"} naira`}
              style={[ui.padAmount, { color: theme.textPrimary }]}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              ₦{displayed}
              {amountSuffix && <Text style={{ fontSize: 14, color: theme.textSecondary }}>{amountSuffix}</Text>}
            </Text>
            {accessory}
            {available !== undefined && <View
              style={[ui.balancePill, { backgroundColor: theme.surfaceSoft }]}
            >
              <Ionicons
                name="wallet-outline"
                size={16}
                color={theme.textSecondary}
              />
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                {limitLabel} {money(available)}
              </Text>
            </View>}
            <Text
              style={[
                ui.padHint,
                {
                  color:
                    overLimit
                      ? theme.danger
                      : theme.textSecondary,
                },
              ]}
            >
              {overLimit
                ? "Amount exceeds the limit"
                : "Enter an amount to continue."}
            </Text>
          </View>
          <View style={ui.keypad}>
            {[
              "1",
              "2",
              "3",
              "4",
              "5",
              "6",
              "7",
              "8",
              "9",
              ".",
              "0",
              "delete",
            ].map((key) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={
                  key === "delete"
                    ? "Delete last digit"
                    : key === "."
                      ? "Decimal point"
                      : key
                }
                onPress={() => press(key)}
                style={({ pressed }) => [
                  ui.key,
                  {
                    backgroundColor: pressed ? theme.accentSoft : "transparent",
                  },
                ]}
              >
                {key === "delete" ? (
                  <Ionicons
                    name="chevron-back"
                    size={27}
                    color={theme.textPrimary}
                  />
                ) : (
                  <Text
                    style={{
                      fontSize: 30,
                      fontWeight: "600",
                      color: theme.textPrimary,
                    }}
                  >
                    {key}
                  </Text>
                )}
              </Pressable>
            ))}
          </View>
          <View style={ui.pillButton}>
            <BudgetButton
              title="Continue"
              pill
              theme={theme}
              disabled={!valid}
              onPress={onDone}
            />
          </View>
        </ScrollView>
      </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
/** Amount-only version of the budget keypad, usable inside forms and sheets. */
export function AmountInput({
  value = "", onChangeText, theme, title = "Enter amount", available, allowEmpty,
  style, placeholder = "0.00", placeholderTextColor, accessibilityLabel,
}: TextInputProps & { theme: ThemePalette; title?: string; available?: number; allowEmpty?: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const { fontSize, fontWeight, fontFamily, letterSpacing, textAlign, ...fieldStyle } = StyleSheet.flatten(style) || {};
  const [whole, fraction] = value.split(".");
  const display = value ? `${Number(whole || 0).toLocaleString("en-NG")}${fraction !== undefined ? `.${fraction}` : ""}` : placeholder;
  return <>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel || title}: ${value || "0"} naira`}
      onPress={() => { Keyboard.dismiss(); setDraft(value); setOpen(true); }}
      style={[fieldStyle as ViewStyle, { justifyContent: "center" }]}
    >
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: fontSize || 20, fontWeight: fontWeight || "700", fontFamily, letterSpacing, textAlign, color: value ? theme.textPrimary : placeholderTextColor || theme.textSecondary }}>{display}</Text>
    </Pressable>
    <AmountPad visible={open} value={draft} onChange={setDraft} onClose={() => setOpen(false)}
      onDone={() => { onChangeText?.(draft); setOpen(false); }} theme={theme} title={title} available={available} allowEmpty={allowEmpty} />
  </>;
}
export function SavingsDate({
  label,
  value,
  onChange,
  theme,
}: {
  label: string;
  value: string;
  onChange: (day: string) => void;
  theme: ThemePalette;
}) {
  const [open, setOpen] = useState(false);
  const date = new Date(`${value}T12:00:00`);
  return (
    <View>
      <BudgetCopy theme={theme}>{label}</BudgetCopy>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        onPress={() => {
          setOpen(true);
        }}
        style={[ui.input, ui.row, { borderColor: theme.border }]}
      >
        <Ionicons name="calendar-outline" size={19} color={theme.accent} />
        <Text style={{ color: theme.textPrimary }}>
          {date.toLocaleDateString("en-NG", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </Text>
      </Pressable>
      <ScrollingDatePicker visible={open} value={date} title={label} theme={theme}
        onChange={selected => onChange(localDate(selected))} onClose={() => setOpen(false)} />
    </View>
  );
}
export const ui = StyleSheet.create({
  header: {
    flexShrink: 0,
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  back: {
    flexShrink: 0,
    width: 44,
    height: 44,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  heading: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  content: { padding: 20, paddingTop: 8, paddingBottom: 120, gap: 16 },
  card: { borderWidth: 1, borderRadius: 23, padding: 20, gap: 12 },
  copy: { fontSize: 13, lineHeight: 20 },
  amount: { fontSize: 34, fontWeight: "800", letterSpacing: -1 },
  label: { fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  button: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8,
  },
  input: {
    minHeight: 54,
    borderWidth: 1,
    borderRadius: 15,
    padding: 15,
    fontSize: 16,
  },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,.4)",
  },
  sheet: {
    padding: 22,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    maxHeight: "92%",
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#A7A1AA",
    alignSelf: "center",
    marginBottom: 14,
  },
  padContent: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24 },
  padDisplay: {
    flex: 1,
    minHeight: 230,
    justifyContent: "center",
    alignItems: "center",
  },
  padAmount: {
    fontSize: 50,
    textAlign: "center",
    fontWeight: "700",
    width: "100%",
  },
  balancePill: {
    flexDirection: "row",
    gap: 7,
    alignItems: "center",
    alignSelf: "center",
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 30,
    marginTop: 14,
  },
  pillButton: {
    width: 160,
    alignSelf: "center",
    marginTop: 18,
    borderRadius: 30,
    overflow: "hidden",
  },
  padHint: {
    textAlign: "center",
    fontSize: 12,
    marginTop: 8,
    marginBottom: 24,
  },
  keypad: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
  },
  key: {
    width: "31%",
    minHeight: 58,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
  },
});


