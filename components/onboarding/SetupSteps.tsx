import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { dateKey, parseDateKey } from "../../src/dates/selection";
import { ONBOARDING_THEME as theme } from "../../src/onboarding/brand";
import { firstStepForGoals } from "../../src/onboarding/personalization";
import { createCompletionAction } from "../../src/onboarding/completion";
import type { useAppStore } from "../../src/store";
import OnboardingReveal from "../OnboardingReveal";
import BirthDatePicker from "./BirthDatePicker";
import SetupFrame, { SetupOption } from "./SetupFrame";

type Store = ReturnType<typeof useAppStore>;
type Navigation = { onNext?: () => void; onPrevious?: () => void };
type Preferences = Pick<Store, "saveSetupStage" | "preferencesReady" | "setupError"> & Navigation;

export function BirthdayStep({ dateOfBirth, saveOnboardingBirthday, saveSetupStage, setupReady, setupError }: Pick<Store, "saveOnboardingBirthday" | "saveSetupStage" | "setupReady" | "setupError"> & { dateOfBirth?: string }) {
  const [date, setDate] = useState(() => parseDateKey(dateOfBirth) || new Date(2000, 5, 15, 12));
  const [hasChosenDate, setHasChosenDate] = useState(!!dateOfBirth);
  const [scrolling, setScrolling] = useState(false);
  const selectDate = useCallback((update: (current: Date) => Date) => {
    setDate(update);
    setHasChosenDate(true);
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const next = async (skip = false) => {
    if (saving.current || !setupReady || (!skip && (!hasChosenDate || scrolling))) return;
    saving.current = true; setBusy(true); setError("");
    try {
      if (skip) await saveSetupStage("job");
      else await saveOnboardingBirthday(dateKey(date));
    } catch { setError("Couldn't save your progress. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  return <SetupFrame step={1} title="When's your birthday?"
    description="Tap or scroll to select your date of birth. It stays on this device."
    button={busy ? "Saving your date..." : "Next step"} busy={busy} disabled={!setupReady || !hasChosenDate || scrolling} error={error || setupError}
    onContinue={() => void next()} onSkip={() => void next(true)}>
    <OnboardingReveal order={3}><BirthDatePicker value={date} onChange={selectDate} onScrollingChange={setScrolling} disabled={busy} /></OnboardingReveal>
  </SetupFrame>;
}

const OPTIONS = [
  { id: "employed", title: "Employed", subtitle: "I currently have a job", icon: "briefcase-outline" },
  { id: "unemployed", title: "Unemployed", subtitle: "I'm currently not working", icon: "time-outline" },
  { id: "student", title: "Student", subtitle: "I'm currently studying", icon: "school-outline" },
] as const;
export function JobStep({ employmentStatus, setEmploymentStatus, saveSetupStage, preferencesReady, setupError, onPrevious, onNext }: Preferences & Pick<Store, "employmentStatus" | "setEmploymentStatus">) {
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
    if (saving.current || !preferencesReady) return;
    saving.current = true; setBusy(true); setError("");
    try { if (onNext) onNext(); else await saveSetupStage("goals"); }
    catch { setError("Couldn't save your progress. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  const previous = async () => {
    if (saving.current || !preferencesReady) return;
    saving.current = true; setBusy(true); setError("");
    try { if (onPrevious) onPrevious(); else await saveSetupStage("birthday"); }
    catch { setError("Couldn't go back. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  return <SetupFrame step={2} totalSteps={onNext ? 2 : 5} title="What do you do?" description="Choose the option that fits you best."
    button={busy ? "Saving..." : onNext ? "Done" : employmentStatus ? "Next step" : "Skip for now"} busy={busy} disabled={!preferencesReady} error={error || setupError} onContinue={() => void continueSetup()} onBack={() => void previous()}>
    {OPTIONS.map((option, index) => <OnboardingReveal key={option.id} order={3 + index}><SetupOption {...option} selected={employmentStatus === option.id} disabled={busy || !preferencesReady} onPress={() => void choose(option.id)} /></OnboardingReveal>)}
  </SetupFrame>;
}
const GOALS = [
  { id: "track_spending", title: "Track my spending", subtitle: "See where my money goes", icon: "analytics-outline" },
  { id: "save_money", title: "Save more money", subtitle: "Set money aside for a goal", icon: "wallet-outline" },
  { id: "stick_to_budget", title: "Stick to a budget", subtitle: "Plan how much to spend", icon: "pie-chart-outline" },
  { id: "manage_expenses", title: "Manage my expenses", subtitle: "Organise everyday payments", icon: "receipt-outline" },
] as const;
export function GoalsStep({ onboardingGoals, setOnboardingGoals, saveSetupStage, preferencesReady, setupError, onPrevious, onNext }: Preferences & Pick<Store, "onboardingGoals" | "setOnboardingGoals">) {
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
    if (saving.current || !preferencesReady) return;
    saving.current = true; setBusy(true); setError("");
    try { if (onNext) onNext(); else await saveSetupStage("pin"); }
    catch { setError("Couldn't save your progress. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  const returnToEmployment = async () => {
    if (saving.current || !preferencesReady) return;
    saving.current = true; setBusy(true); setError("");
    try { await saveSetupStage("job"); }
    catch { setError("Couldn't save your progress. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  return <SetupFrame step={onNext ? 1 : 3} totalSteps={onNext ? 2 : 5} onBack={onPrevious || (() => void returnToEmployment())} title="What matters to you?" description="Choose as many goals as you like."
    button={busy ? "Saving..." : onNext || selected.length ? "Next step" : "Skip for now"} busy={busy} disabled={!preferencesReady} error={error || setupError} onContinue={() => void continueSetup()}>
    {GOALS.map((goal, index) => <OnboardingReveal key={goal.id} order={3 + index}><SetupOption {...goal} multiple selected={selected.includes(goal.id)} disabled={busy || !preferencesReady} onPress={() => void toggle(goal.id)} /></OnboardingReveal>)}
  </SetupFrame>;
}

export function CompletionStep({ completeOnboarding, onboardingGoals, onFinish, preview }: Pick<Store, "onboardingGoals" | "completeOnboarding"> & { onFinish: () => void; preview?: boolean }) {
  const recommendation = firstStepForGoals(onboardingGoals);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submit] = useState(createCompletionAction);
  const finish = async () => {
    setError("");
    await submit(completeOnboarding, onFinish, setIsSubmitting, setError);
  };
  return <SetupFrame step={5} eyebrow="YOU'RE ALL SET" title={"Your journey\nstarts here."} description={recommendation.copy}
    button={preview ? "Finish preview" : isSubmitting ? "Setting up your account..." : error ? "Try again" : "Enter TallySpends"} busy={isSubmitting} error={error} onContinue={() => void finish()}>
    <OnboardingReveal order={3}><View style={s.summary}>{(preview ? ["Your preview is complete", "Your account and PIN are unchanged"] : ["Your preferences are saved on this device", "Your six-digit app PIN is set", "Some financial features may need extra verification"]).map(text => <View key={text} style={s.row}><Ionicons name="checkmark-circle-outline" size={21} color={theme.accent} /><Text style={s.text}>{text}</Text></View>)}</View></OnboardingReveal>
  </SetupFrame>;
}
const s = StyleSheet.create({ summary: { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 23, padding: 20, gap: 18 }, row: { flexDirection: "row", alignItems: "center", gap: 12 }, text: { flex: 1, color: theme.textSecondary, fontSize: 12, lineHeight: 19 } });
