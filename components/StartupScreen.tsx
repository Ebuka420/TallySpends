import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { StatusBar } from "expo-status-bar";
import { useReducedMotion } from "../src/accessibility";
import { LAUNCH, revealAt } from "../src/startup/motion";
import { THEME_PALETTES } from "../src/theme";
import AnimatedLaunchMark from "./AnimatedLaunchMark";
import type { LaunchMarkTarget } from "../src/startup/LaunchPresentation";

export const LAUNCH_BACKGROUND = LAUNCH.light;
export const LAUNCH_BACKGROUND_DARK = LAUNCH.dark;

export default function StartupScreen({ destinationReady, onReady, onLayout, targetMark, onRevealDestination }: {
  dark: boolean;
  destinationReady: boolean;
  onReady: () => void;
  onLayout: () => Promise<void>;
  targetMark?: LaunchMarkTarget | null;
  onRevealDestination?: () => void;
}) {
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const markSize = Math.min(156, width * .4, height * .25);
  const theme = THEME_PALETTES.aurora.light;
  const [laidOut, setLaidOut] = useState(false);
  const [assetReady, setAssetReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [formed, setFormed] = useState(false);
  const [slow, setSlow] = useState(false);
  const clock = useSharedValue(0);
  const scale = useSharedValue(.965);
  const opacity = useSharedValue(1);
  const delivered = useRef(false);
  const finishFormation = useCallback(() => setFormed(true), []);
  const finish = useCallback(() => {
    if (!delivered.current) { delivered.current = true; onReady(); }
  }, [onReady]);
  const loaded = useCallback(() => setAssetReady(true), []);

  useEffect(() => {
    if (!laidOut || reduced === null) return;
    let active = true;
    const frame = requestAnimationFrame(() => {
      // A committed, opaque React surface exists before the OS surface is removed.
      void onLayout().finally(() => { if (active) setStarted(true); });
    });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [laidOut, reduced, onLayout]);

  useEffect(() => {
    if (!started || reduced === null) return;
    if (reduced || formed) {
      cancelAnimation(clock); cancelAnimation(scale);
      clock.value = LAUNCH.formation; scale.value = 1;
      let active = true;
      if (!formed) void Promise.resolve().then(() => { if (active) finishFormation(); });
      return () => { active = false; };
    }
    if (!assetReady) return;
    clock.value = withTiming(LAUNCH.formation, { duration: LAUNCH.formation, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, finished => {
      if (finished) scheduleOnRN(finishFormation);
    });
    scale.value = withDelay(1000, withSpring(1, { duration: 840, dampingRatio: 1, overshootClamping: true, reduceMotion: ReduceMotion.System }));
    return () => { cancelAnimation(clock); cancelAnimation(scale); };
  }, [started, assetReady, reduced, formed, clock, scale, finishFormation]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", state => {
      // Returning from a native prompt/app switch never restarts the formation.
      if (state !== "active") finishFormation();
    });
    return () => listener.remove();
  }, [finishFormation]);

  useEffect(() => {
    // A failed image decode must not trap authentication behind a launch screen.
    if (!started || assetReady) return;
    const timer = setTimeout(finishFormation, 1500);
    return () => clearTimeout(timer);
  }, [started, assetReady, finishFormation]);

  useEffect(() => {
    if (!destinationReady) { opacity.value = 1; return; }
    if (!started || !formed) return;
    onRevealDestination?.();
    opacity.value = withTiming(0, { duration: reduced ? 0 : LAUNCH.exit, easing: Easing.inOut(Easing.cubic) }, finished => {
      if (finished) scheduleOnRN(finish);
    });
    return () => cancelAnimation(opacity);
  }, [started, formed, destinationReady, reduced, opacity, finish, onRevealDestination]);

  useEffect(() => {
    if (destinationReady) return;
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [destinationReady]);

  const screenStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const targetX = targetMark ? targetMark.x + targetMark.size / 2 - width / 2 : 0;
  const targetY = targetMark ? targetMark.y + targetMark.size / 2 - height / 2 : 0;
  const targetScale = targetMark ? targetMark.size / markSize : 1;
  const markStyle = useAnimatedStyle(() => {
    const p = reduced ? 0 : 1 - opacity.value;
    return { transform: [{ translateX: targetX * p }, { translateY: targetY * p }, { scale: scale.value * (1 + (targetScale - 1) * p) }] };
  });
  const seedStyle = useAnimatedStyle(() => ({
    opacity: revealAt(clock.value, 0, 200) * (1 - revealAt(clock.value, 1000, 300)) * (started ? 1 : 0),
    transform: [
      { translateX: markSize * (28 / 288) * revealAt(clock.value, 480, 520) },
      { translateY: markSize * (5 / 288) * revealAt(clock.value, 480, 520) },
      { scale: .7 + .3 * revealAt(clock.value, 0, 360) },
    ],
  }));
  const nameStyle = useAnimatedStyle(() => ({
    opacity: revealAt(clock.value, LAUNCH.wordmarkStart, LAUNCH.wordmarkDuration) * opacity.value * opacity.value,
    transform: [{ translateY: 16 * (1 - revealAt(clock.value, LAUNCH.wordmarkStart, LAUNCH.wordmarkDuration)) }],
  }));

  return <Animated.View onLayout={() => setLaidOut(true)} style={[StyleSheet.absoluteFill, styles.screen, { backgroundColor: LAUNCH.light }, screenStyle]}
    accessibilityViewIsModal accessible accessibilityLabel="TallySpends is starting" accessibilityState={{ busy: true }}>
    <StatusBar style="dark" />
    <View style={{ width: markSize, height: markSize }}>
      <Animated.View style={[StyleSheet.absoluteFill, markStyle]}>
        <AnimatedLaunchMark clock={clock} size={markSize} dark={false} onLoad={loaded} />
      </Animated.View>
      <Animated.View style={[styles.seed, { backgroundColor: theme.accent }, seedStyle]} />
      <View style={[styles.nameMask, { top: markSize + 10, width: Math.max(260, width - 48) }]}>
        <Animated.Text allowFontScaling={false} style={[styles.name, { color: theme.textPrimary }, nameStyle]}>TallySpends</Animated.Text>
      </View>
    </View>
    {slow && !destinationReady && <Text accessibilityLiveRegion="polite" style={[styles.waiting, { color: theme.textSecondary }]}>Preparing your app…</Text>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  screen: { alignItems: "center", justifyContent: "center", zIndex: 100 },
  seed: { position: "absolute", width: 8, height: 8, borderRadius: 4, top: "50%", left: "50%", marginTop: -4, marginLeft: -4 },
  nameMask: { position: "absolute", alignSelf: "center", overflow: "hidden", paddingBottom: 4 },
  name: { fontSize: 32, lineHeight: 42, fontWeight: "800", letterSpacing: -.8, textAlign: "center" },
  waiting: { position: "absolute", bottom: "12%", fontSize: 13 },
});
