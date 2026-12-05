import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { AccessibilityInfo, AppState, Platform, Pressable, type PressableProps, type StyleProp, type ViewProps, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, Easing, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { createHomeEntrance, HOME_STAGES, MOTION, motionProgress, settledProgress, type HomeStage } from "./tokens";

const Preference = createContext(true);
export function MotionPreferenceProvider({ children }: { children: ReactNode }) {
  const initial = useReducedMotion();
  const [reduced, setReduced] = useState(initial);
  useEffect(() => {
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => listener.remove();
  }, []);
  return <Preference.Provider value={reduced}>{children}</Preference.Provider>;
}
export const useMotionReduced = () => useContext(Preference);
export const motionEase = Easing.bezier(...MOTION.ease);

const HomeEntrance = createContext<{ clock: SharedValue<number>; homeVisible: boolean } | null>(null);
export function HomeMotionProvider({ unlocked, homeVisible, ownerKey = "session", children }: { unlocked: boolean; homeVisible: boolean; ownerKey?: string; children: ReactNode }) {
  const reduced = useMotionReduced();
  const clock = useSharedValue(0);
  const entrance = useRef({ ownerKey, gate: createHomeEntrance() });
  useEffect(() => {
    // Reset presentation state without remounting the navigation stack.
    if (entrance.current.ownerKey !== ownerKey) {
      entrance.current = { ownerKey, gate: createHomeEntrance() };
      cancelAnimation(clock); clock.value = 0;
    }
    const gate = entrance.current.gate;
    if (gate.claim(unlocked, homeVisible)) {
      clock.value = reduced || AppState.currentState === "background" ? MOTION.duration.entrance
        : withTiming(MOTION.duration.entrance, { duration: MOTION.duration.entrance, easing: Easing.linear });
    } else if (gate.started && (reduced || !unlocked || !homeVisible)) {
      cancelAnimation(clock); clock.value = MOTION.duration.entrance;
    }
  }, [unlocked, homeVisible, ownerKey, reduced, clock]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", state => {
      if (state !== "active" && entrance.current.gate.started) { cancelAnimation(clock); clock.value = MOTION.duration.entrance; }
    });
    return () => { listener.remove(); cancelAnimation(clock); };
  }, [clock]);
  const value = useMemo(() => ({ clock, homeVisible }), [clock, homeVisible]);
  return <HomeEntrance.Provider value={value}>{children}</HomeEntrance.Provider>;
}

export function useHomeStage(stage: HomeStage, kind: "rise" | "scale" | "fade" | "card" = "rise") {
  const context = useContext(HomeEntrance);
  const clock = context?.clock;
  const active = context?.homeVisible ?? false;
  const reduced = useMotionReduced();
  const start = HOME_STAGES[stage];
  return useAnimatedStyle(() => {
    const time = clock && active && !reduced ? clock.value : MOTION.duration.entrance;
    const p = motionProgress(time, start);
    const settle = kind === "card" ? settledProgress(time, start) : p;
    return { opacity: p, transform: [
      { translateY: kind === "rise" ? MOTION.distance.section * (1 - p) : kind === "card" ? MOTION.distance.card * (1 - settle) : 0 },
      { scale: kind === "scale" ? MOTION.scale.control + (1 - MOTION.scale.control) * p : 1 },
    ] };
  });
}
export function HomeStageView({ stage, kind, style, ...props }: ViewProps & { stage: HomeStage; kind?: "rise" | "scale" | "fade" | "card" }) {
  const animated = useHomeStage(stage, kind);
  return <Animated.View {...props} style={[style, animated]} />;
}

/** Presentation only. Children and requests mount immediately, regardless of animation. */
export function useRevealStyle(visible = true, distance: number = MOTION.distance.section, delay = 0) {
  const reduced = useMotionReduced();
  const progress = useSharedValue(reduced && visible ? 1 : 0);
  useEffect(() => {
    progress.value = !visible ? 0 : reduced ? 1 : withDelay(delay, withTiming(1, { duration: MOTION.duration.reveal, easing: motionEase }));
    return () => cancelAnimation(progress);
  }, [visible, reduced, progress, delay]);
  return useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ translateY: reduced ? 0 : distance * (1 - progress.value) }] }));
}
export function MotionReveal({ style, visible = true, distance, delay, ...props }: ViewProps & { visible?: boolean; distance?: number; delay?: number }) {
  const animated = useRevealStyle(visible, distance, delay);
  return <Animated.View {...props} style={[style, animated]} />;
}
/** Never retains outgoing financial data. A new identity replaces the child immediately. */
export function MotionSwap({ identity, hidden = false, children }: { identity: string; hidden?: boolean; children: ReactNode }) {
  return <Animated.View style={{ opacity: hidden ? 0 : 1 }} pointerEvents={hidden ? "none" : "auto"}
    accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}>
    <MotionReveal key={identity} visible={!hidden} distance={4}>{children}</MotionReveal>
  </Animated.View>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export function MotionPressable({ style, onPressIn, onPressOut, onHoverIn, onHoverOut, onPress, disabled, feedback = false, ...props }: Omit<ComponentPropsWithRef<typeof Pressable>, "style"> & {
  style?: PressableProps["style"]; feedback?: boolean;
}) {
  const reduced = useMotionReduced();
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);
  useEffect(() => { if (disabled || reduced) { cancelAnimation(scale); scale.value = 1; } }, [disabled, reduced, scale]);
  useEffect(() => () => cancelAnimation(scale), [scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <AnimatedPressable {...props} disabled={disabled} style={[typeof style === "function" ? style({ pressed: !disabled && pressed, hovered }) : style, animated]}
    onHoverIn={event => { if (typeof style === "function") setHovered(true); onHoverIn?.(event); }}
    onHoverOut={event => { if (typeof style === "function") setHovered(false); onHoverOut?.(event); }}
    onPressIn={event => { if (typeof style === "function") setPressed(true); if (!disabled && !reduced) scale.set(withTiming(MOTION.scale.press, { duration: MOTION.duration.press })); onPressIn?.(event); }}
    onPressOut={event => { if (typeof style === "function") setPressed(false); scale.set(reduced ? 1 : withSpring(1, MOTION.spring)); onPressOut?.(event); }}
    onPress={event => { if (feedback && !reduced && Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {}); onPress?.(event); }} />;
}

/** Layout work is limited to an explicit disclosure action, never a scroll frame. */
export function MotionDisclosure({ open, children, style }: { open: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useMotionReduced();
  return <Animated.View style={[{ overflow: "hidden" }, style]} layout={reduced ? undefined : LinearTransition.duration(MOTION.duration.fast)}>
    {open ? <MotionReveal distance={4}>{children}</MotionReveal> : null}
  </Animated.View>;
}
