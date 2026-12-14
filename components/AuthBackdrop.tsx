import { useFocusEffect } from "expo-router";
import { ReactNode, useCallback, useEffect, useId, useState } from "react";
import {
  Animated,
  AppState,
  Easing,
  StyleSheet,
  StyleProp,
  ViewStyle,
  Text,
  View,
} from "react-native";
import Svg, { Defs, Ellipse, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import Reanimated, { cancelAnimation, Easing as MotionEasing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";
import { useReducedMotion } from "../src/accessibility";
import { ONBOARDING_THEME as theme } from "../src/onboarding/brand";
export { useReducedMotion } from "../src/accessibility";

// Leave a clear central lane for the wallet mark at every phone width.
const symbols = [
  { kind: "coin", x: 12, phase: 0.09, angle: -30 },
  { kind: "bars", x: 27, phase: 0.22, angle: 8 },
  { kind: "naira", x: 79, phase: 0.12, angle: -24 },
  { kind: "coin", x: 94, phase: 0.28, angle: 34 },
  { kind: "trend", x: 6, phase: 0.39, angle: -12 },
  { kind: "naira", x: 17, phase: 0.56, angle: 16 },
  { kind: "bars", x: 88, phase: 0.51, angle: -14 },
  { kind: "coin", x: 7, phase: 0.73, angle: 26 },
  { kind: "trend", x: 74, phase: 0.78, angle: 8 },
  { kind: "naira", x: 92, phase: 0.92, angle: -18 },
  { kind: "coin", x: 25, phase: 0.95, angle: -32 },
  { kind: "trend", x: 90, phase: 0.02, angle: 12 },
] as const;
type SymbolSpec = typeof symbols[number];

function FinanceSymbol({ kind }: { kind: SymbolSpec["kind"] }) {
  const id = "coin" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const color = theme.logoMiddle;
  if (kind === "naira") return <Text allowFontScaling={false} style={styles.naira}>₦</Text>;
  return (
    <Svg width={40} height={40} viewBox="0 0 32 32">
      {kind === "coin" ? <>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={theme.logoStart} />
            <Stop offset="0.5" stopColor={color} />
            <Stop offset="1" stopColor={theme.logoEnd} />
          </LinearGradient>
        </Defs>
        <Ellipse cx="17" cy="25" rx="10" ry="3" fill={color} opacity={0.08} />
        <Ellipse cx="17" cy="15" rx="9" ry="12" fill={color} />
        <Ellipse cx="15" cy="14" rx="8" ry="11" fill={"url(#" + id + ")"} />
        <Ellipse cx="15" cy="14" rx="6" ry="9" fill="none" stroke={theme.logoStart} strokeWidth={0.6} opacity={0.5} />
        <Path d="M13 19 V9 L17 19 V9 M11 13 H19 M11 15 H19" fill="none" stroke={theme.accentSoft} strokeWidth={0.8} />
      </> : kind === "bars" ? <>
        <Rect x="5" y="21" width="4" height="7" rx="1" fill={color} />
        <Rect x="13" y="15" width="4" height="13" rx="1" fill={color} />
        <Rect x="21" y="7" width="4" height="21" rx="1" fill={color} />
      </> : <Path d="M3 27 L12 16 L18 21 L28 6 M21 7 L28 6 L28 13" stroke={color} strokeWidth={1.3} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
    </Svg>
  );
}

function FallingSymbol({ symbol, clock, height }: { symbol: SymbolSpec; clock: SharedValue<number>; height: number }) {
  const motion = useAnimatedStyle(() => {
    // Whole passes per loop keep each symbol moving continuously across resets.
    const passes = symbol.kind === "coin" ? 3 : 2;
    const t = (clock.value * passes + symbol.phase) % 1;
    const drift = Math.sin(t * Math.PI * 2 + symbol.phase * Math.PI);
    return {
      opacity: Math.min(1, t * 13, (1 - t) * 13) * (passes === 3 ? 0.36 : 0.27),
      transform: [
        { translateY: t * (height + 48) - 24 },
        { translateX: drift * 10 },
        { rotate: `${symbol.angle + drift * 18}deg` },
        { scaleX: symbol.kind === "coin" ? 0.78 + 0.22 * Math.cos(t * Math.PI * 6) : 1 },
      ],
    };
  });
  return <Reanimated.View style={[styles.symbol, { left: `${symbol.x}%` }, motion]}>
    <FinanceSymbol kind={symbol.kind} />
  </Reanimated.View>;
}

export default function AuthBackdrop() {
  const reduced = useReducedMotion();
  const clock = useSharedValue(0);
  const [height, setHeight] = useState(0);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(AppState.currentState === "active");
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => setActive(state === "active"));
    return () => subscription.remove();
  }, []);
  const running = focused && active && reduced === false;
  useEffect(() => {
    if (!running) return;
    clock.value = 0;
    clock.value = withRepeat(withTiming(1, { duration: 24000, easing: MotionEasing.linear }), -1);
    return () => cancelAnimation(clock);
  }, [running, clock]);
  return <View style={styles.backdrop} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    onLayout={event => setHeight(event.nativeEvent.layout.height)}>
    {height > 0 && symbols.map(symbol => <FallingSymbol key={symbol.phase} symbol={symbol} clock={clock} height={height} />)}
  </View>;
}

export function AuthEntrance({ children, trigger, style, delay = 0, fromY = 0 }: {
  children: ReactNode;
  trigger?: string;
  style?: StyleProp<ViewStyle>;
  delay?: number;
  fromY?: number;
}) {
  const reduced = useReducedMotion();
  const distance = theme.identity.motion.distance;
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced === null) return;
    if (reduced) { progress.setValue(1); return; }
    progress.setValue(0);
    const entrance = Animated.timing(progress, {
      toValue: 1,
      duration: theme.identity.motion.duration + 220,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    entrance.start();
    return () => entrance.stop();
  }, [trigger, reduced, progress, delay]);
  return (
    <Animated.View style={[style, {
      opacity: progress,
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [fromY * distance / 5, 0] }) }],
    }]}>
      {children}
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" },
  symbol: { position: "absolute", top: 0, width: 40, height: 40, marginLeft: -20, marginTop: -20, alignItems: "center", justifyContent: "center" },
  naira: { color: theme.logoMiddle, fontSize: 27, fontWeight: "500" },
});
