import { useState } from "react";
import { useRouter } from "expo-router";
import GoalsOnboardingScreen from "./onboarding/goals";
import JobScreen from "./onboarding/job";
// Reuse the actual setup questions. Editing preferences never reruns registration,
// PIN setup, KYC, financial operations or first-time tour enrollment.
export default function PersonalizationSettings() {
  const [step, setStep] = useState(0);
  const router = useRouter();
  return step === 0 ? <GoalsOnboardingScreen onPrevious={() => router.back()} onNext={() => setStep(1)} />
    : <JobScreen onPrevious={() => setStep(0)} onNext={() => router.back()} />;
}
