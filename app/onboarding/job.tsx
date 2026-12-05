import { useRef, useState } from "react";
import SetupFrame, { SetupOption } from "../../components/onboarding/SetupFrame";
import OnboardingReveal from "../../components/OnboardingReveal";
import { useAppStore } from "../../src/store";

const OPTIONS = [
  { id: "employed", title: "Employed", subtitle: "I currently have a job", icon: "briefcase-outline" },
  { id: "unemployed", title: "Unemployed", subtitle: "I'm currently not working", icon: "time-outline" },
  { id: "student", title: "Student", subtitle: "I'm currently studying", icon: "school-outline" },
] as const;
export default function JobScreen({ onNext, onPrevious }: { onNext?: () => void; onPrevious?: () => void } = {}) {
  const { employmentStatus, setEmploymentStatus, saveSetupStage, setupReady, setupError } = useAppStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const choose = async (id: string) => {
    if (saving.current) return;
    saving.current = true; setBusy(true); setError("");
    try { await setEmploymentStatus(id); }
    catch { setError("Couldn't save your status. Select it again to retry."); }
    finally { saving.current = false; setBusy(false); }
  };
  const continueSetup = async () => {
    if (saving.current || !setupReady) return;
    saving.current = true; setBusy(true); setError("");
    try { if (onNext) onNext(); else await saveSetupStage("goals"); }
    catch { setError("Couldn't save your progress. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  return <SetupFrame step={onNext ? 2 : 1} totalSteps={onNext ? 2 : 4} visual={3} eyebrow="A LITTLE ABOUT YOU" title={"A clearer picture\nof your everyday."} description="What best describes your current status? This is optional and saved on this device for your account."
    button={busy ? "Saving your choice..." : "Continue"} busy={busy} disabled={!setupReady} error={error || setupError} onContinue={() => void continueSetup()} onSkip={() => void continueSetup()} onBack={onPrevious}>
    {OPTIONS.map((option, index) => <OnboardingReveal key={option.id} order={3 + index}><SetupOption {...option} selected={employmentStatus === option.id} disabled={busy} onPress={() => void choose(option.id)} /></OnboardingReveal>)}
  </SetupFrame>;
}