import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AuthForm } from "../components/AuthScreen";
import { IntroSlides } from "../components/onboarding/OnboardingScreen";
import { BirthdayStep, CompletionStep, GoalsStep, JobStep } from "../components/onboarding/SetupSteps";
import PinScreen from "../components/PinScreen";
import StartupScreen from "../components/StartupScreen";
import { ONBOARDING_THEME as theme } from "../src/onboarding/brand";
import type { SetupStage } from "../src/onboarding/personalization";
import { LaunchPresentation, type LaunchMarkTarget } from "../src/startup/LaunchPresentation";

type Page = "intro" | "signup" | "login" | SetupStage;
const noAction = async () => {};

function ReplayIntroduction({ open, exit }: { open: (page: Page) => void; exit: () => void }) {
  const [finished, setFinished] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [target, setTarget] = useState<LaunchMarkTarget | null>(null);
  const finish = useCallback(() => setFinished(true), []);
  const reveal = useCallback(() => setRevealed(true), []);
  const measure = useCallback((next: LaunchMarkTarget) => {
    setTarget(old => old && old.x === next.x && old.y === next.y && old.size === next.size ? old : next);
  }, []);

  return <LaunchPresentation.Provider value={{
    revealed: finished || revealed, landing: !finished && !!target, onMarkLayout: finished ? undefined : measure,
  }}>
    <View style={s.screen} pointerEvents={finished ? "auto" : "none"} accessibilityElementsHidden={!finished}
      importantForAccessibility={finished ? "auto" : "no-hide-descendants"}>
      <IntroSlides preview={{ open, exit }} />
    </View>
    {!finished && <StartupScreen expectsMark dark={false} destinationReady targetMark={target}
      onLayout={noAction} onReady={finish} onRevealDestination={reveal} />}
  </LaunchPresentation.Provider>;
}

// These answers belong only to this mounted replay. No real session or setup
// actions are supplied to any of the shared screens.
export default function IntroPreviewScreen() {
  const router = useRouter();
  const [page, open] = useState<Page>("intro");
  const [lastForm, setLastForm] = useState<"signup" | "login">("signup");
  const [date, setDate] = useState<string>();
  const [job, setJob] = useState<string | null>(null);
  const [goals, setGoals] = useState<string[]>([]);
  const exit = () => router.canGoBack() ? router.back() : router.replace("/(tabs)/more");
  const saveSetupStage = async (stage: SetupStage) => open(stage);
  const preferences = { saveSetupStage, preferencesReady: true, setupError: "" };

  if (page === "intro") return <ReplayIntroduction open={open} exit={exit} />;
  const auth = page === "signup" || page === "login";
  const previous: Record<Exclude<Page, "intro">, Page> = {
    signup: "intro", login: "intro", birthday: lastForm, job: "birthday", goals: "job", pin: "goals", complete: "pin",
  };
  return <SafeAreaView edges={["top"]} style={s.screen}>
    <View style={s.toolbar}>
      <Pressable accessibilityRole="button" style={s.action} onPress={() => open(previous[page])}>
        <Text style={s.link}>{auth ? "Replay" : "Back"}</Text>
      </Pressable>
      <Text style={s.label}>Preview only</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Exit preview" style={s.action} onPress={exit}>
        <Text style={s.link}>Exit</Text>
      </Pressable>
    </View>
    <SafeAreaProvider>
      {auth && <AuthForm key={page} mode={page} preview={{ open, next: () => { setLastForm(page); open("birthday"); } }} />}
      {page === "birthday" && <BirthdayStep dateOfBirth={date} setupReady setupError="" saveSetupStage={saveSetupStage}
        saveOnboardingBirthday={async value => { setDate(value); open("job"); }} />}
      {page === "job" && <JobStep {...preferences} employmentStatus={job} setEmploymentStatus={async value => setJob(value)} />}
      {page === "goals" && <GoalsStep {...preferences} onboardingGoals={goals} setOnboardingGoals={async value => setGoals(value)} />}
      {page === "pin" && <>
        <PinScreen theme={theme} setup onboarding preview onSubmit={noAction} />
        <SafeAreaView edges={["bottom"]}>
          <Pressable accessibilityRole="button" style={s.next} onPress={() => open("complete")}>
            <Text style={s.nextText}>Skip PIN in preview</Text>
          </Pressable>
        </SafeAreaView>
      </>}
      {page === "complete" && <CompletionStep preview onboardingGoals={goals} completeOnboarding={noAction} onFinish={exit} />}
    </SafeAreaProvider>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  toolbar: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8 },
  action: { width: 76, minHeight: 44, alignItems: "center", justifyContent: "center" },
  link: { fontSize: 14, fontWeight: "600", color: theme.accent },
  label: { fontSize: 13, color: theme.textSecondary },
  next: { alignSelf: "center", backgroundColor: theme.accent, borderRadius: 16, paddingHorizontal: 34, paddingVertical: 16, marginBottom: 12 },
  nextText: { color: theme.onAccent, fontWeight: "600" },
});
