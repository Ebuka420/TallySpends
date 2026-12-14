import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { requireOptionalNativeModule } from "expo";
import { loadAsync } from "expo-font";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    AppState,
    Platform,
    Pressable,
    Text,
    useColorScheme,
    View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { EmailVerificationProvider, useEmailVerification } from "../components/EmailVerification";
import QrIntentResume from "../components/QrIntentResume";
import RadialFloatingBot from "../components/RadialFloatingBot";
import SecurityGate, { useSecurity } from "../components/SecurityGate";
import SmartCoachTutorialLayer from "../components/SmartCoachTutorialLayer";
import StartupScreen from "../components/StartupScreen";
import { smsReaderAvailable } from "../modules/tally-sms-reader";
import { createBankRequest } from "../src/banking/backend";
import { usePushNotifications } from "../src/hooks/usePushNotifications";
import {
    HomeMotionProvider,
    MotionPreferenceProvider,
    useMotionReduced,
} from "../src/motion/Motion";
import { MOTION } from "../src/motion/tokens";
import {
    authenticatedNavigationTarget,
    canAccessOnboarding,
    canAccessEmailVerification,
} from "../src/onboarding/access";
import { ONBOARDING_THEME } from "../src/onboarding/brand";
import { useIntroStatus } from "../src/onboarding/intro";
import { getProfileSnapshot } from "../src/profile/repository";
import {
    LaunchPresentation,
    type LaunchMarkTarget,
} from "../src/startup/LaunchPresentation";
import { LAUNCH } from "../src/startup/motion";
import { useAppStore } from "../src/store";
import {
    initializeSubscription,
    refreshSubscription,
    signOutPurchases,
} from "../src/subscriptions/revenuecat";
import ThemeExperience from "../src/ThemeExperience";
import { cancelSmsSync, syncBankAlerts } from "../src/transactions/smsSync";

// Expo tools are not part of the app UI; release builds have no dev menu.
if (__DEV__) {
  try {
    requireOptionalNativeModule<{
      setToolsButtonVisible?: (visible: boolean) => void;
    }>("ExpoDevMenu")?.setToolsButtonVisible?.(false);
  } catch {
    /* Not installed in release/web builds. */
  }
}

// Hold the native launch screen until the branded React loading screen has laid out.
void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: false, duration: 0 });

const authenticatedScreens = [
  "(tabs)",
  "add-budget",
  "add-savings",
  "automatic-tracking",
  "delete-account",
  "ajo-create",
  "ajo-details",
  "ajo",
  "budget-details",
  "budgetspending",
  "customerservice",
  "deposit",
  "insights",
  "insightssum",
  "intro-preview",
  "invitation",
  "joint-savings-details",
  "joint-savings",
  "linkbank",
  "linkedcards",
  "membership",
  "notifications",
  "profile",
  "personalization",
  "complete-profile",
  "rateus",
  "request",
  "savings-details",
  "savings-lock",
  "savingsprogress",
  "settings-about",
  "settings-dashboard",
  "settings-login",
  "settings-password",
  "settings-savings",
  "settings-security",
  "settings-themes",
  "settings",
  "support",
  "transaction-details",
  "transaction-history",
  "edit-transaction",
  "transfer",
  "withdraw",
  "wallet",
  "wallet-verification",
  "wallet-history",
  "manual-transaction",
  "youngins",
  "youngins-create",
  "youngins-overview",
  "youngins-edit",
] as const;

function PushNotifications() {
  const security = useSecurity();
  usePushNotifications(security.unlocked);
  return null;
}

export default function RootLayout() {
  return (
    <MotionPreferenceProvider>
      <ThemeExperience>
        <RootLayoutContent />
      </ThemeExperience>
    </MotionPreferenceProvider>
  );
}
function RootLayoutContent() {
  const segments = useSegments();
  const { isAuthenticated, loading, theme, purchaseUserId } = useAppStore();
  const systemScheme = useColorScheme();
  // Native launch follows the OS, before saved in-app appearance has hydrated.
  const [launchDark] = useState(() => systemScheme === "dark");
  const productIntro = useIntroStatus();
  const [iconsReady, setIconsReady] = useState(false);
  const [iconError, setIconError] = useState(false);
  const [fontAttempt, setFontAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    // Vector icons render an empty Text until their font is loaded. Preload both
    // families used by app screens before mounting navigation in Expo Go too.
    const timeout = setTimeout(() => {
      if (active) setIconError(true);
    }, 30000);
    void Promise.resolve()
      .then(() =>
        loadAsync({ ...Ionicons.font, ...MaterialCommunityIcons.font }),
      )
      .then(() => {
        if (active) {
          setIconsReady(true);
          setIconError(false);
        }
      })
      .catch(() => {
        if (active) setIconError(true);
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [fontAttempt]);
  const [introComplete, setIntroComplete] = useState(false);
  const [authRevealed, setAuthRevealed] = useState(false);
  const [launchTarget, setLaunchTarget] = useState<LaunchMarkTarget | null>(
    null,
  );
  const revealDestination = useCallback(() => setAuthRevealed(true), []);
  const registerLaunchTarget = useCallback(
    (target: LaunchMarkTarget) =>
      setLaunchTarget((current) =>
        current &&
        current.x === target.x &&
        current.y === target.y &&
        current.size === target.size
          ? current
          : target,
      ),
    [],
  );
  const [destinationReady, setDestinationReady] = useState(false);
  const destinationFrame = useRef(0);
  const nativeHide = useRef<Promise<void> | null>(null);
  const finishIntro = useCallback(() => setIntroComplete(true), []);
  const showLaunchScreen = useCallback(() => {
    nativeHide.current ??= SplashScreen.hideAsync().catch(() => {});
    return nativeHide.current;
  }, []);
  const destinationLaidOut = useCallback(() => {
    cancelAnimationFrame(destinationFrame.current);
    destinationFrame.current = requestAnimationFrame(() => {
      destinationFrame.current = requestAnimationFrame(() =>
        setDestinationReady(true),
      );
    });
  }, []);
  useEffect(() => () => cancelAnimationFrame(destinationFrame.current), []);
  const topLevelGroup = String(segments[0] || "");
  const hasLaunchMark = topLevelGroup === "unlock" || topLevelGroup === "intro";

  useEffect(() => {
    if (!isAuthenticated) void signOutPurchases();
    else void initializeSubscription(purchaseUserId);
  }, [isAuthenticated, purchaseUserId]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && isAuthenticated) void refreshSubscription();
    });
    return () => listener.remove();
  }, [isAuthenticated]);

  // Prepare guarded navigation alongside the motion. The overlay is cosmetic:
  // SecurityGate + Stack.Protected remain the only authority for account access.
  const appReady =
    !loading && iconsReady && (isAuthenticated || productIntro.ready);
  return (
    <LaunchPresentation.Provider
      value={{
        revealed: introComplete || authRevealed,
        landing: !introComplete && hasLaunchMark && !!launchTarget,
        onMarkLayout: introComplete ? undefined : registerLaunchTarget,
      }}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: introComplete ? theme.background : LAUNCH.light,
        }}
      >
        <View
          style={{ flex: 1 }}
          pointerEvents={introComplete ? "auto" : "none"}
          accessibilityElementsHidden={!introComplete}
          importantForAccessibility={
            introComplete ? "auto" : "no-hide-descendants"
          }
        >
          {iconError ? (
            <View
              onLayout={destinationLaidOut}
              style={{
                flex: 1,
                backgroundColor: theme.background,
                justifyContent: "center",
                alignItems: "center",
                padding: 28,
                gap: 16,
              }}
            >
              <Text
                accessibilityLiveRegion="polite"
                style={{ color: theme.textPrimary, textAlign: "center" }}
              >
                Couldn&apos;t load the app icons. Check your connection to the
                development server and try again.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setIconError(false);
                  setFontAttempt((value) => value + 1);
                }}
                style={{
                  padding: 14,
                  backgroundColor: theme.accent,
                  borderRadius: 12,
                }}
              >
                <Text style={{ color: theme.background, fontWeight: "700" }}>
                  Try again
                </Text>
              </Pressable>
            </View>
          ) : appReady ? (
            <GestureHandlerRootView
              onLayout={destinationLaidOut}
              style={{ flex: 1, backgroundColor: theme.background }}
            >
              <SecurityGate authenticated={isAuthenticated}>
                <EmailVerificationProvider>
                  <AppNavigation
                    presentationReady={introComplete}
                    isAuthenticated={isAuthenticated}
                    topLevelGroup={topLevelGroup}
                    introSeen={productIntro.seen}
                  />
                </EmailVerificationProvider>
              </SecurityGate>
            </GestureHandlerRootView>
          ) : introComplete ? (
            <View
              style={{
                flex: 1,
                backgroundColor: theme.background,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                accessibilityLiveRegion="polite"
                style={{ color: theme.textSecondary }}
              >
                Preparing your app…
              </Text>
            </View>
          ) : null}
        </View>
        {!introComplete && (
          <StartupScreen
            dark={launchDark}
            expectsMark={!iconError && (hasLaunchMark || (!isAuthenticated && !productIntro.seen))}
            targetMark={hasLaunchMark ? launchTarget : null}
            onRevealDestination={revealDestination}
            destinationReady={destinationReady && (appReady || iconError)}
            onReady={finishIntro}
            onLayout={showLaunchScreen}
          />
        )}
      </View>
    </LaunchPresentation.Provider>
  );
}
function AppNavigation({
  isAuthenticated,
  topLevelGroup,
  introSeen,
  presentationReady = true,
}: {
  isAuthenticated: boolean;
  topLevelGroup: string;
  introSeen: boolean;
  presentationReady?: boolean;
}) {
  const security = useSecurity();
  const emailVerification = useEmailVerification();
  const segments = useSegments();
  const reduced = useMotionReduced();
  const homeVisible =
    presentationReady &&
    topLevelGroup === "(tabs)" &&
    (!segments[1] || String(segments[1]) === "index");
  const {
    theme,
    token,
    refreshToken,
    login,
    refreshTransactions,
    setupIncomplete,
    setupLoading,
    onboardingStage,
  } = useAppStore();
  const emailVerified = emailVerification.status?.emailVerified === true;
  const router = useRouter();
  // Track the last route the user was on while fully unlocked, so we can
  // restore it after a PIN unlock instead of always landing on home.
  const lastUnlockedRoute = useRef<string | null>(null);
  const owner = getProfileSnapshot().scope;
  const smsSession = useRef({
    token,
    refreshToken,
    login,
    refreshTransactions,
  });
  useEffect(() => {
    smsSession.current = { token, refreshToken, login, refreshTransactions };
  }, [token, refreshToken, login, refreshTransactions]);
  useEffect(() => {
    if (
      !owner ||
      !isAuthenticated ||
      !security.unlocked ||
      Platform.OS !== "android" ||
      !smsReaderAvailable()
    )
      return;
    const sync = () => {
      const session = smsSession.current;
      void syncBankAlerts(
        owner,
        (signal) =>
          createBankRequest(
            {
              token: session.token,
              refreshToken: session.refreshToken,
              saveTokens: async (next, refresh) => {
                if (getProfileSnapshot().scope !== owner)
                  throw new Error("Account changed");
                await session.login(next, refresh);
              },
            },
            signal,
          ),
        (signal) => session.refreshTransactions(true, signal),
      ).catch(() => {});
    };
    sync();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
      else cancelSmsSync();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === "active") sync();
    }, 60000);
    return () => {
      subscription.remove();
      clearInterval(interval);
      cancelSmsSync();
    };
  }, [owner, isAuthenticated, security.unlocked]);
  // Record the last active authenticated route so we can restore it after unlock.
  useEffect(() => {
    if (isAuthenticated && security.unlocked && topLevelGroup !== "unlock" && topLevelGroup !== "onboarding") {
      const path = "/" + segments.join("/");
      if (path !== "/unlock") lastUnlockedRoute.current = path;
    }
  });
  useEffect(() => {
    const target = authenticatedNavigationTarget({
      authenticated: isAuthenticated,
      hasSession: !!token,
      unlocked: security.unlocked,
      setupLoading,
      setupIncomplete,
      emailVerified,
      stage: onboardingStage,
      topLevelGroup,
    });
    if (!target) return;
    // After a PIN unlock, go back to where the user was rather than home.
    if (target === "/(tabs)" && topLevelGroup === "unlock" && lastUnlockedRoute.current && lastUnlockedRoute.current !== "/unlock") {
      router.replace(lastUnlockedRoute.current as never);
    } else {
      router.replace(target as never);
    }
  }, [
    isAuthenticated,
    security.unlocked,
    setupLoading,
    setupIncomplete,
    emailVerified,
    onboardingStage,
    topLevelGroup,
    router,
  ]);
  return (
    <HomeMotionProvider
      ownerKey={isAuthenticated ? owner || "preparing" : "signed-out"}
      unlocked={isAuthenticated && security.unlocked}
      homeVisible={homeVisible}
    >
      <View style={{ flex: 1 }}>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: reduced ? "none" : "fade_from_bottom",
            animationDuration: MOTION.duration.page,
            contentStyle: { backgroundColor: theme.background },
          }}
        >
          <Stack.Protected
            guard={
              !isAuthenticated && (!introSeen || topLevelGroup === "intro")
            }
          >
            <Stack.Screen
              name="intro"
              options={{
                animation: reduced ? "none" : "fade",
                gestureEnabled: false,
                contentStyle: { backgroundColor: ONBOARDING_THEME.background },
              }}
            />
          </Stack.Protected>
          <Stack.Protected guard={!isAuthenticated && introSeen}>
            <Stack.Screen name="login" options={{ animation: "none", gestureEnabled: false }} />
            <Stack.Screen name="signup" options={{ animation: reduced ? "none" : "fade", gestureEnabled: false }} />
            <Stack.Screen
              name="auth"
              options={{ animation: "none", gestureEnabled: false }}
            />
          </Stack.Protected>
          <Stack.Protected
            guard={canAccessEmailVerification({
              authenticated: isAuthenticated,
              hasSession: !!token,
              incomplete: setupIncomplete || setupLoading,
              unlocked: security.unlocked,
            })}
          >
            <Stack.Screen name="verify-email" />
          </Stack.Protected>
          <Stack.Protected
            guard={canAccessOnboarding({
              authenticated: isAuthenticated,
              hasSession: !!token,
              incomplete: setupIncomplete || setupLoading,
              unlocked: security.unlocked,
              emailVerified,
            })}
          >
            <Stack.Screen
              name="onboarding"
              options={{
                contentStyle: { backgroundColor: ONBOARDING_THEME.background },
                gestureEnabled: false,
              }}
            />
          </Stack.Protected>
          <Stack.Protected guard={isAuthenticated && !security.unlocked}>
            {/* Lock/logout must cover outgoing private screens immediately. The
                authenticated destination owns the successful-unlock fade. */}
            <Stack.Screen
              name="unlock"
              options={{ animation: "none", gestureEnabled: false }}
            />
          </Stack.Protected>
          <Stack.Protected guard={isAuthenticated && security.unlocked}>
            {authenticatedScreens.map((name) => (
              <Stack.Screen
                key={name}
                name={name}
                options={
                  name === "(tabs)"
                    ? {
                        animation: reduced ? "none" : "fade",
                        animationDuration: MOTION.duration.page,
                      }
                    : undefined
                }
              />
            ))}
          </Stack.Protected>
        </Stack>
        <PushNotifications />
        <QrIntentResume authenticated={isAuthenticated && security.unlocked} />
        {isAuthenticated &&
          security.unlocked &&
          !["onboarding", "intro-preview", "verify-email", "personalization", "wallet", "wallet-verification", "wallet-history", "complete-profile"].includes(topLevelGroup) && (
            <SmartCoachTutorialLayer theme={theme} />
          )}
        {isAuthenticated &&
          security.unlocked &&
          !["onboarding", "intro-preview", "verify-email", "personalization", "wallet", "wallet-verification", "wallet-history", "complete-profile"].includes(topLevelGroup) && <RadialFloatingBot />}
      </View>
    </HomeMotionProvider>
  );
}
