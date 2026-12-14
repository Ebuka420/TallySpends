import { JobStep } from "../../components/onboarding/SetupSteps";
import { useAppStore } from "../../src/store";

export default function JobScreen(props: { onNext?: () => void; onPrevious?: () => void } = {}) {
  const { employmentStatus, setEmploymentStatus, saveSetupStage, preferencesReady, setupError } = useAppStore();
  return <JobStep {...props} employmentStatus={employmentStatus} setEmploymentStatus={setEmploymentStatus} saveSetupStage={saveSetupStage} preferencesReady={preferencesReady} setupError={setupError} />;
}
