import { useRef } from "react";
import { Alert } from "react-native";
import { useRouter } from "expo-router";
import PinScreen from "../../components/PinScreen";
import { ONBOARDING_THEME } from "../../src/onboarding/brand";
import { useAppStore } from "../../src/store";
export default function OnboardingPin() {
  const router = useRouter();
  const { configureOnboardingPin, saveSetupStage } = useAppStore();
  const canceling = useRef(false);
  const cancel = () => {
    if (canceling.current) return;
    canceling.current = true;
    void saveSetupStage("goals").catch(error => {
      canceling.current = false;
      Alert.alert("Couldn't go back", error instanceof Error ? error.message : "Please try again.");
    });
  };
  return <PinScreen theme={ONBOARDING_THEME} setup onboarding onSubmit={async pin => {
    await configureOnboardingPin(pin);
    router.replace("/onboarding/complete");
  }} onCancel={cancel} />;
}
