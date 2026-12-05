import { useRef, useState } from "react";
import SetupFrame, { SetupOption } from "../../components/onboarding/SetupFrame";
import OnboardingReveal from "../../components/OnboardingReveal";
import { useAppStore } from "../../src/store";

const GOALS = [
  { id: "track_spending", title: "Track my spending", icon: "analytics-outline" },
  { id: "save_money", title: "Save more money", icon: "wallet-outline" },
  { id: "stick_to_budget", title: "Stick to a budget", icon: "pie-chart-outline" },
  { id: "manage_expenses", title: "Manage my expenses", icon: "receipt-outline" },
] as const;
export default function GoalsOnboardingScreen({ onNext, onPrevious }: { onNext?: () => void; onPrevious?: () => void } = {}) {
  const { onboardingGoals, setOnboardingGoals, saveSetupStage, setupReady, setupError } = useAppStore();
  const selected = onboardingGoals ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const toggle = async (id: string) => {
    if (saving.current) return;
    saving.current = true; setBusy(true); setError("");
    try { await setOnboardingGoals(selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id]); }
    catch { setError("Couldn't save your goals. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  const continueSetup = async () => {
    if (saving.current || !setupReady) return;
    saving.current = true; setBusy(true); setError("");
    try { if (onNext) onNext(); else await saveSetupStage("pin"); }
    catch { setError("Couldn't save your progress. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  const returnToEmployment = async () => {
    if (saving.current || !setupReady) return;
    saving.current = true; setBusy(true); setError("");
    try { await saveSetupStage("job"); }
    catch { setError("Couldn't save your progress. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  return <SetupFrame step={onNext ? 1 : 2} totalSteps={onNext ? 2 : 4} onBack={onPrevious || (() => void returnToEmployment())} visual={2} eyebrow="MAKE ROOM FOR WHAT MATTERS" title={"Your goals.\nYour next chapter."} description="Choose what matters to you. Your choices shape the guidance you see. You can choose more than one."
    button={busy ? "Saving your choice..." : "Continue"} busy={busy} disabled={!setupReady} error={error || setupError} onContinue={() => void continueSetup()} onSkip={() => void continueSetup()}>
    {GOALS.map((goal, index) => <OnboardingReveal key={goal.id} order={3 + index}><SetupOption {...goal} multiple selected={selected.includes(goal.id)} disabled={busy} onPress={() => void toggle(goal.id)} /></OnboardingReveal>)}
  </SetupFrame>;
}
