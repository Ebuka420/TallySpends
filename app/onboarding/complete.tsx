import { useRouter } from "expo-router";
import { CompletionStep } from "../../components/onboarding/SetupSteps";
import { useAppStore } from "../../src/store";

export default function CompleteScreen() {
  const router = useRouter();
  const { completeOnboarding, onboardingGoals } = useAppStore();
  return <CompletionStep onFinish={() => router.replace("/unlock")} completeOnboarding={completeOnboarding} onboardingGoals={onboardingGoals} />;
}
