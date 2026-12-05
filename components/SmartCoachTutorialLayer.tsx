import { coachCardLayout } from "../src/coach/spotlight";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname, useRouter } from "expo-router";
import React, { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { Animated, AppState, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Mask, Rect } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "./AuthBackdrop";
import { getProfileSnapshot, subscribeProfile } from "../src/profile/repository";
import { beginAppTour, consumeAutomaticSuppression, consumeTutorialReplay, finishTutorial, getTourSnapshot, startTutorial, stopTutorial, TUTORIALS, setTutorialStep, useTour, type TutorialPage } from "../src/coach/tutorials";
import { useEmailVerification } from "./EmailVerification";
import { verificationPendingKey } from "../src/security/emailVerification";
import type { ThemePalette } from "../src/theme";
import { MOTION } from "../src/motion/tokens";
import { useCoachModalOpen } from "../src/coach/modalCoordinator";
export type LayoutRect = { x: number; y: number; width: number; height: number };
const targets = new Map<string, LayoutRect>();
const measurements = new Map<string, () => void>();
const revealers = new Map<string, () => void>();
export function setCoachTutorialAnchor(x: number, y: number, size = 58) { targets.set("coach", { x, y, width: size, height: size }); }
export function clearCoachTutorialAnchor() { targets.delete("coach"); }
export function TutorialTarget({ id, children, style, scrollRef, scrollOffsetRef }: { id: string; children: React.ReactNode; style?: any; scrollRef?: React.RefObject<any>; scrollOffsetRef?: React.RefObject<number> }) {
  const ref = useRef<React.ElementRef<typeof View>>(null);
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const measure = useCallback(() => ref.current?.measureInWindow((x, y, w, h) => {
    if (w > 0 && h > 0) targets.set(id, { x, y, width: w, height: h }); else targets.delete(id);
  }), [id]);
  useEffect(() => {
    measurements.set(id, measure);
    revealers.set(id, () => {
      const rect = targets.get(id);
      if (!rect || !scrollRef?.current || !scrollOffsetRef) return;
      const top = insets.top + 24, bottom = height - insets.bottom - 150;
      const delta = rect.y < top ? rect.y - top : rect.y + rect.height > bottom ? rect.y + rect.height - bottom : 0;
      if (Math.abs(delta) > 2) scrollRef.current.scrollTo({ y: Math.max(0, scrollOffsetRef.current + delta), animated: reduced === false });
    });
    measure();
    return () => { measurements.delete(id); revealers.delete(id); targets.delete(id); };
  }, [id, height, width, reduced, insets.top, insets.bottom, measure, scrollRef, scrollOffsetRef]);
  return <View ref={ref} collapsable={false} onLayout={measure} style={style}>{children}</View>;
}
export function pageForPath(path: string): TutorialPage | null {
  if (["/", "/(tabs)", "/(tabs)/"].includes(path)) return "home";
  if (path.endsWith("/expenses")) return "expenses";
  if (path.endsWith("/budget")) return "budget";
  if (path.endsWith("/analytics")) return "analytics";
  if (path === "/profile") return "profile";
  return null;
}
export default function SmartCoachTutorialLayer({ theme }: { theme: ThemePalette }) {
  const pathname = usePathname(), router = useRouter();
  const page = pageForPath(pathname);
  const verification = useEmailVerification();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const tour = useTour();
  const coachModalOpen = useCoachModalOpen();
  const profile = useSyncExternalStore(subscribeProfile, getProfileSnapshot, getProfileSnapshot);
  const owner = profile.scope;
  const [measurement, setMeasurement] = useState<{ key: string; rect: LayoutRect | null } | null>(null);
  const [cardHeight, setCardHeight] = useState(280);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [opacity] = useState(() => new Animated.Value(0));
  const previousPath = useRef(pathname);
  const expectedPath = useRef<string | null>(null);
  const entranceSettledOwner = useRef<string | null>(null);
  const step = tour.page ? TUTORIALS[tour.page][tour.step] : null;
  const measurementKey = `${owner}:${tour.page}:${tour.step}:${tour.phase}:${pathname}:${width}:${height}`;
  const highlight = measurement?.key === measurementKey ? measurement.rect : null;
  const visible = !coachModalOpen && !!owner && owner === tour.owner && !!tour.page;
  const routeFor = (index: number) => tour.page ? TUTORIALS[tour.page][index]?.route : undefined;
  const navigate = (route?: string) => {
    if (!route || route === pathname) return;
    expectedPath.current = route;
    router.replace((route === "/" ? "/(tabs)" : "/(tabs)" + route) as never);
  };
  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await action(); } catch { setError("Couldn't save tour progress. Please try again."); }
    finally { lock.current = false; setBusy(false); }
  };
  const go = (index: number) => void run(async () => {
    if (!tour.page) return;
    if (index >= TUTORIALS[tour.page].length) { await finishTutorial("completed"); return; }
    await setTutorialStep(index); navigate(routeFor(index));
  });
  const advance = useEffectEvent((index: number) => go(index));
  const leave = () => void run(async () => { await finishTutorial("skipped"); if (tour.page === "app") navigate("/"); });
  useEffect(() => {
    if (!owner || !page) return;
    void consumeTutorialReplay(owner, page);
  }, [owner, page]);
  useEffect(() => {
    let alive = true, attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    if (entranceSettledOwner.current !== owner) entranceSettledOwner.current = null;
    const attempt = async () => {
      if (coachModalOpen) return;
      if (consumeAutomaticSuppression()) return;
      if (!alive || AppState.currentState !== "active" || ++attempts > 20) return;
      try {
        if (!owner || !page || verification.status?.emailVerified !== true && await AsyncStorage.getItem(verificationPendingKey(owner)) === "true") return;
        if (!alive || getProfileSnapshot().scope !== owner) return;
        if (page !== "home" || getTourSnapshot().page) return;
        measurements.get("home-overview")?.();
        await new Promise(resolve => setTimeout(resolve, 120));
        if (!alive || getProfileSnapshot().scope !== owner) return;
        if (targets.has("home-overview")) {
          if (entranceSettledOwner.current !== owner && reduced === false) {
            await new Promise(resolve => setTimeout(resolve, MOTION.duration.entrance));
            if (!alive || AppState.currentState !== "active" || getProfileSnapshot().scope !== owner) return;
          }
          entranceSettledOwner.current = owner;
          await startTutorial(owner, "app");
          return;
        }
      } catch { /* Retry transient initialization without interrupting the app. */ }
      if (alive) timer = setTimeout(() => void attempt(), 1500);
    };
    timer = setTimeout(() => void attempt(), 650);
    const resume = AppState.addEventListener("change", state => {
      clearTimeout(timer);
      if (state === "active") { attempts = 0; timer = setTimeout(() => void attempt(), 650); }
    });
    return () => { alive = false; clearTimeout(timer); resume.remove(); };
  }, [owner, page, reduced, coachModalOpen, verification.status?.emailVerified]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", state => { if (state !== "active") stopTutorial(); });
    return () => { listener.remove(); stopTutorial(); };
  }, [owner]);
  useEffect(() => {
    if (pathname !== previousPath.current) {
      if (expectedPath.current === pathname) expectedPath.current = null;
      else if (visible) stopTutorial();
      previousPath.current = pathname;
    }
  }, [pathname, visible]);
  useEffect(() => {
    if (!visible) return;
    Keyboard.dismiss(); opacity.setValue(reduced === false ? 0 : 1);
    const animation = Animated.timing(opacity, { toValue: 1, duration: reduced === false ? 260 : 0, useNativeDriver: true });
    animation.start(); return () => animation.stop();
  }, [visible, tour.step, tour.phase, reduced, opacity]);
  useEffect(() => {
    if (!visible || tour.phase !== "steps" || !step?.target) return;
    let ticks = 0, stable = 0, last: LayoutRect | undefined;
    const target = step.target;
    const timer = setInterval(() => {
      measurements.get(target)?.();
      const rect = targets.get(target);
      const expected = !step.route || step.route === pathname;
      if (expected && rect && rect.width > 0 && rect.height > 0 && rect.x >= 0 && rect.x < width && rect.y >= insets.top && rect.y + rect.height < height - insets.bottom) {
        stable = last && Math.abs(last.y - rect.y) < 2 && Math.abs(last.x - rect.x) < 2 ? stable + 1 : 0;
        last = rect;
        if (stable >= 1) setMeasurement({ key: measurementKey, rect });
      } else { stable = 0; setMeasurement({ key: measurementKey, rect: null }); }
      if (++ticks === 2) revealers.get(target)?.();
      if (ticks === 18 && stable < 1) advance(tour.step + 1);
    }, 160);
    return () => clearInterval(timer);
  }, [visible, tour.phase, tour.step, step?.target, step?.route, measurementKey, pathname, width, height, insets.top, insets.bottom]);
  const offer = tour.phase === "offer", complete = tour.phase === "complete";
  const placement = coachCardLayout(width, height, insets.top, insets.bottom, cardHeight, offer || complete ? null : highlight);
  const title = offer ? "Welcome to your financial clarity." : complete ? "You're all set." : step?.title || "A little clarity";
  const copy = offer ? "Let's show you around. Just the essentials." : complete ? "Your money. Your goals. A clearer way forward." : step?.message;
  return <Modal transparent statusBarTranslucent navigationBarTranslucent visible={visible} animationType="none" onRequestClose={complete ? () => { stopTutorial(); navigate("/"); } : leave}>
    {visible && <View style={{ flex: 1 }} accessibilityViewIsModal>
      <Pressable accessibilityLabel="Tour backdrop" style={StyleSheet.absoluteFill} onPress={() => {}} accessible={false}>
        <Svg width={width} height={height}>
          <Mask id="tourMask" x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse"><Rect width={width} height={height} fill="white" />{!offer && !complete && highlight && <Rect x={highlight.x - 5} y={highlight.y - 5} width={highlight.width + 10} height={highlight.height + 10} rx={18} fill="black" />}</Mask>
          <Rect width={width} height={height} fill="rgba(12,10,20,0.48)" mask="url(#tourMask)" />
          {!offer && !complete && highlight && <Rect x={highlight.x - 4} y={highlight.y - 4} width={highlight.width + 8} height={highlight.height + 8} rx={17} stroke={theme.accent} strokeWidth={1.5} fill="none" />}
        </Svg>
      </Pressable>
      <Animated.View style={{ position: "absolute", ...placement, opacity, transform: [{ translateY: opacity.interpolate({ inputRange: [0,1], outputRange: [8,0] }) }] }}>
        <ScrollView onContentSizeChange={(_, h) => { if (Math.abs(h - cardHeight) > 2) setCardHeight(h); }} style={{ backgroundColor: theme.surface, borderRadius: 24, borderWidth: 1, borderColor: theme.border }} contentContainerStyle={{ padding: 22, gap: 14 }}>
          <Text style={{ color: theme.accent, fontWeight: "700", fontSize: 11, letterSpacing: 1.5 }}>SMART COACH</Text>
          {!offer && !complete && <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary, fontSize: 12 }}>{tour.step + 1} of {TUTORIALS[tour.page!].length}</Text>}
          <Text accessibilityRole="header" style={{ color: theme.textPrimary, fontSize: 24, lineHeight: 30, fontWeight: "600" }}>{title}</Text>
          <Text style={{ color: theme.textSecondary, fontSize: 15, lineHeight: 23 }}>{copy}</Text>
          {!offer && !complete && step?.target && !highlight && <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Finding this part of your app...</Text>}
          {!!error && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text>}
          <Pressable accessibilityRole="button" disabled={busy} style={{ minHeight: 48, justifyContent: "center", alignItems: "center", backgroundColor: theme.accent, borderRadius: 15, padding: 12, opacity: busy ? .5 : 1 }} onPress={() => {
            if (offer) void run(async () => { await beginAppTour(); navigate(routeFor(tour.step)); });
            else if (complete) { stopTutorial(); navigate("/"); }
            else go(tour.step + 1);
          }}><Text style={{ color: theme.onAccent, fontWeight: "700" }}>{busy ? "Saving..." : offer ? tour.step > 0 ? "Resume tour" : "Show me around" : complete ? "Explore TallySpends" : tour.step === TUTORIALS[tour.page!].length - 1 ? "Finish" : "Next"}</Text></Pressable>
          {!complete && <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" }}>
            {!offer && tour.step > 0 && <Pressable accessibilityRole="button" disabled={busy} style={{ minHeight: 44, padding: 12 }} onPress={() => go(tour.step - 1)}><Text style={{ color: theme.textSecondary }}>Back</Text></Pressable>}
            <Pressable accessibilityRole="button" disabled={busy} onPress={leave} style={{ minHeight: 44, padding: 12 }}><Text style={{ color: theme.textSecondary }}>{offer ? "Maybe later" : "Skip tour"}</Text></Pressable>
          </View>}
        </ScrollView>
      </Animated.View>
    </View>}
  </Modal>;
}
