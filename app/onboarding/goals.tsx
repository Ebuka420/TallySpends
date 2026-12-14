import { GoalsStep } from "../../components/onboarding/SetupSteps";
import { useAppStore } from "../../src/store";

export default function GoalsOnboardingScreen(props: { onNext?: () => void; onPrevious?: () => void } = {}) {
  const { onboardingGoals, setOnboardingGoals, saveSetupStage, preferencesReady, setupError } = useAppStore();
  return <GoalsStep {...props} onboardingGoals={onboardingGoals} setOnboardingGoals={setOnboardingGoals} saveSetupStage={saveSetupStage} preferencesReady={preferencesReady} setupError={setupError} />;
}
