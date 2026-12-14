import { Redirect } from "expo-router";
import { ActivityIndicator, Text, View } from "react-native";
import { ONBOARDING_THEME } from "../../src/onboarding/brand";
import { onboardingIndexTarget } from "../../src/onboarding/access";
import { useAppStore } from "../../src/store";

const stageRoutes = {
  birthday: "/onboarding/birthday",
  goals: "/onboarding/goals",
  job: "/onboarding/job",
  pin: "/onboarding/pin",
  complete: "/onboarding/complete",
} as const;

export default function OnboardingIndex() {
  const { setupReady, setupLoading, setupIncomplete, onboardingStage, setupError } = useAppStore();
  const target = onboardingIndexTarget(setupReady, setupIncomplete, onboardingStage);
  if (target) return <Redirect href={stageRoutes[onboardingStage]} />;

  return <View style={{ flex: 1, backgroundColor: ONBOARDING_THEME.background, alignItems: "center", justifyContent: "center", padding: 28, gap: 12 }}>
    {setupLoading && <ActivityIndicator color={ONBOARDING_THEME.accent} />}
    <Text accessibilityLiveRegion="polite" style={{ color: ONBOARDING_THEME.textSecondary, textAlign: "center" }}>
      {setupError || (setupLoading ? "Loading your saved setup..." : "Returning to your account...")}
    </Text>
  </View>;
}
