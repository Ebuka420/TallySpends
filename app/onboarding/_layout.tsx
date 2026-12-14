import { Stack } from "expo-router";
import { useMemo } from "react";
import { ONBOARDING_THEME } from "../../src/onboarding/brand";
import { useReducedMotion } from "../../components/AuthBackdrop";
import { canAccessOnboardingStage } from "../../src/onboarding/access";
import { useAppStore } from "../../src/store";

export const unstable_settings = { anchor: "index" };

export default function AccountSetupLayout() {
  const reduced = useReducedMotion();
  const { setupReady, onboardingStage } = useAppStore();
  const screenOptions = useMemo(() => ({
    headerShown: false,
    contentStyle: { backgroundColor: ONBOARDING_THEME.background },
    animation: reduced !== false ? "none" as const : "fade" as const,
  }), [reduced]);
  return <Stack screenOptions={screenOptions}>
    <Stack.Screen name="index" />
    <Stack.Protected guard={canAccessOnboardingStage("birthday", onboardingStage, setupReady)}><Stack.Screen name="birthday" /></Stack.Protected>
    <Stack.Protected guard={canAccessOnboardingStage("goals", onboardingStage, setupReady)}><Stack.Screen name="goals" /></Stack.Protected>
    <Stack.Protected guard={canAccessOnboardingStage("job", onboardingStage, setupReady)}><Stack.Screen name="job" /></Stack.Protected>
    <Stack.Protected guard={canAccessOnboardingStage("pin", onboardingStage, setupReady)}><Stack.Screen name="pin" /></Stack.Protected>
    <Stack.Protected guard={canAccessOnboardingStage("complete", onboardingStage, setupReady)}><Stack.Screen name="complete" options={{ gestureEnabled: false }} /></Stack.Protected>
  </Stack>;
}
