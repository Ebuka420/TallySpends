import { BirthdayStep } from "../../components/onboarding/SetupSteps";
import { useAppStore } from "../../src/store";

export default function BirthdayScreen() {
  const { personalization, saveOnboardingBirthday, saveSetupStage, setupReady, setupError } = useAppStore();
  return <BirthdayStep dateOfBirth={personalization.dateOfBirth} saveOnboardingBirthday={saveOnboardingBirthday} saveSetupStage={saveSetupStage} setupReady={setupReady} setupError={setupError} />;
}
