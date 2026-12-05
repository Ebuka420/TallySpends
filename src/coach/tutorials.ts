import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { assertAccountDataWritable, persistAccountData } from "../security/accountDataGuard";
export type TutorialPage = "app" | "home" | "expenses" | "budget" | "analytics" | "profile";
export type TutorialProgress = Partial<Record<TutorialPage, "completed" | "skipped">>;
export type TourStep = { target: string | null; message: string; title?: string; route?: string };
export type TourState = { owner: string | null; page: TutorialPage | null; step: number; phase: "offer" | "steps" | "complete" };
export type AppTourRecord = { status: "not_started" | "in_progress" | "completed" | "dismissed"; step: number };
const ELIGIBLE_PREFIX = "ts_coach_tutorials_eligible_v1_";
const PROGRESS_PREFIX = "ts_coach_tutorials_progress_v1_";
const ACTIVE_PREFIX = "ts_coach_tutorials_active_v1_";
export const appTourKey = (owner: string) => "ts_app_tour_v1_" + encodeURIComponent(owner);
const key = (prefix: string, owner: string) => prefix + encodeURIComponent(owner.trim().toLowerCase());
export const TUTORIALS: Record<TutorialPage, TourStep[]> = {
  app: [
    { target: "home-overview", route: "/", title: "Your money, at a glance.", message: "See your financial activity and understand where you stand, all in one place." },
    { target: "tab-expenses", route: "/", title: "Every transaction tells a story.", message: "Track what comes in and goes out. Add expenses manually when you need to." },
    { target: "budget-savings", route: "/budget", title: "Give your money a direction.", message: "Find budgets and savings here. Set spending limits and choose goals that matter to you." },
    { target: "budget-ajo", route: "/budget", title: "Some goals are better together.", message: "Explore Ajo options with people you trust. Availability and contributions depend on your account." },
    { target: "tab-analytics", route: "/budget", title: "See the bigger picture.", message: "Understand patterns in your recorded activity. Your insights grow as you add transactions." },
    { target: "coach", route: "/", title: "Your money has a smarter side.", message: "Ask questions and explore your finances with Smart Coach. Available guidance depends on your data and account access." },
  ],
  home: [
    { target: "coach", message: "Hey! I'm your Smart Coach, your personal money companion. I'll help you understand your finances, manage your spending, and make smarter money decisions. Let me show you around!" },
    { target: "home-qr", message: "Here's your personal QR code! Other TallySpends users can scan it to find and connect with you easily." },
    { target: "home-wallet-arrow", message: "Your money, all in one place! Tap this arrow to explore your TallySpends card and switch between linked bank accounts." },
    { target: "home-insights", message: "This is where you can understand your money, explore spending patterns, track progress, and see financial tips." },
    { target: "home-budgets", message: "Stay in control of your spending. Create budgets, set limits, and track how much you have left." },
    { target: null, message: "That's your home! There's plenty more to explore, and I'll be right here whenever you need me." },
  ],
  expenses: [
    { target: "expenses-history", message: "Every naira counts! Find your income and expenses here, organized so you can keep track of your money." },
    { target: "expenses-filters", message: "Use the date controls and category breakdown to narrow down and understand your spending." },
  ],
  budget: [
    { target: "budget-available", message: "This shows what remains of your monthly budget after recorded spending. It is a spending plan, not a bank or wallet balance." },
    { target: "budget-items", message: "Give your money a purpose. Create budgets for everyday categories and keep track of your spending limits." },
    { target: "budget-savings", message: "Create savings goals, set targets, and follow your progress." },
    { target: "budget-ajo", message: "Create or join an Ajo circle, contribute with people you trust, and work towards shared savings goals." },
    { target: null, message: "You're all set! This is where your planning, savings, and Ajo circles begin." },
  ],
  analytics: [
    { target: "analytics-period", message: "Switch between weekly, monthly, and yearly views to explore different periods." },
    { target: "analytics-cashflow", message: "See how much money comes in compared with what goes out, and understand your cash flow." },
    { target: "analytics-spending", message: "Explore your spending patterns using the data recorded in your account." },
  ],
  profile: [
    { target: "profile-completion", message: "Open Complete your profile to save your residential address. NIN and BVN verification are coming soon." },
  ],
};

let tour: TourState = { owner: null, page: null, step: 0, phase: "steps" };
let epoch = 0;
let queue: Promise<unknown> = Promise.resolve();
let replayRequest: { owner: string; page: TutorialPage } | null = null;
let suppressAutomaticTour = false;
const listeners = new Set<() => void>();
const publish = (value: TourState) => { tour = value; listeners.forEach(fn => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getTourSnapshot = () => tour;
export function useTour() { return useSyncExternalStore(subscribe, getTourSnapshot, getTourSnapshot); }
function serialize<T>(action: () => Promise<T>): Promise<T> { const job = queue.catch(() => {}).then(action); queue = job.catch(() => {}); return job; }
export async function enrollFirstTimeUser(owner: string) {
  if (!owner.trim()) return;
  assertAccountDataWritable(owner);
  await persistAccountData(owner, () => AsyncStorage.setItem(key(ELIGIBLE_PREFIX, owner), "1"));
  if (await AsyncStorage.getItem(appTourKey(owner)) === null) {
    await persistAccountData(owner, () => AsyncStorage.setItem(appTourKey(owner), JSON.stringify({ status: "not_started", step: 0 })));
  }
}
export async function isFirstTimeTutorialUser(owner: string) { assertAccountDataWritable(owner); return !!owner.trim() && await AsyncStorage.getItem(key(ELIGIBLE_PREFIX, owner)) === "1"; }
export async function getTutorialProgress(owner: string): Promise<TutorialProgress> {
  assertAccountDataWritable(owner);
  const raw = await AsyncStorage.getItem(key(PROGRESS_PREFIX, owner));
  return raw ? JSON.parse(raw) : {};
}
export async function readAppTour(owner: string): Promise<AppTourRecord | null> {
  assertAccountDataWritable(owner);
  const raw = await AsyncStorage.getItem(appTourKey(owner));
  if (!raw) return null; // Existing accounts are never newly enrolled by reading.
  const record = JSON.parse(raw);
  if (!["not_started","in_progress","completed","dismissed"].includes(record?.status) || !Number.isInteger(record.step) || record.step < 0 || record.step >= TUTORIALS.app.length) throw new Error("Couldn't read your tour progress.");
  return record;
}
export async function markTutorialFinished(owner: string, page: TutorialPage, result: "completed" | "skipped") {
  if (page === "app") { await persistAccountData(owner, () => AsyncStorage.setItem(appTourKey(owner), JSON.stringify({ status: result === "completed" ? "completed" : "dismissed", step: 0 }))); return; }
  const progress = await getTutorialProgress(owner);
  await persistAccountData(owner, () => AsyncStorage.setItem(key(PROGRESS_PREFIX, owner), JSON.stringify({ ...progress, [page]: result })));
}
export function startTutorial(owner: string, page: TutorialPage, replay = false) {
  const started = epoch;
  return serialize(async () => {
    if (!owner.trim() || started !== epoch) return false;
    if (replay) {
      publish({ owner, page, step: 0, phase: "steps" });
      return true;
    }
    if (page !== "app") return false;
    const record = await readAppTour(owner);
    if (!record || record.status === "completed" || record.status === "dismissed") return false;
    // Only a registered first-use tour can resume; there is no replay bypass.
    if (started === epoch) {
      publish({ owner, page, step: record.step, phase: "offer" });
      return true;
    }
    return false;
  });
}
export function queueTutorialReplay(owner: string, page: TutorialPage) {
  const normalized = owner.trim();
  if (!normalized) throw new Error("Sign in before replaying a tutorial.");
  replayRequest = { owner: normalized, page };
  if (page === "app") suppressNextAutomaticTour();
}
export function suppressNextAutomaticTour() { suppressAutomaticTour = true; }
export function consumeAutomaticSuppression() {
  const suppressed = suppressAutomaticTour;
  suppressAutomaticTour = false;
  return suppressed;
}
export async function consumeTutorialReplay(owner: string, currentPage: TutorialPage) {
  const pending = replayRequest;
  if (!pending || pending.owner !== owner.trim()) return false;
  const entryPage = pending.page === "app" ? "home" : pending.page;
  if (entryPage !== currentPage) return false;
  replayRequest = null;
  return startTutorial(owner, pending.page, true);
}
export function beginAppTour() {
  const current = tour, started = epoch;
  return serialize(async () => {
    if (!current.owner || current.page !== "app" || started !== epoch) return;
    const owner = current.owner;
    const step = current.step;
    await persistAccountData(owner, () => AsyncStorage.setItem(appTourKey(owner), JSON.stringify({ status: "in_progress", step })));
    if (started === epoch) publish({ ...current, step, phase: "steps" });
  });
}
export function setTutorialStep(step: number) {
  const current = tour, started = epoch;
  return serialize(async () => {
    if (!current.owner || !current.page || started !== epoch) return;
    if (step < 0 || step >= TUTORIALS[current.page].length) return;
    const owner = current.owner, page = current.page;
    if (page === "app") await persistAccountData(owner, () => AsyncStorage.setItem(appTourKey(owner), JSON.stringify({ status: "in_progress", step })));
    else await persistAccountData(owner, () => AsyncStorage.setItem(key(ACTIVE_PREFIX, owner) + "_" + page, String(step)));
    if (started === epoch) publish({ ...current, step });
  });
}
export function finishTutorial(result: "completed" | "skipped") {
  const current = tour, started = epoch;
  return serialize(async () => {
    if (!current.owner || !current.page || started !== epoch) return;
    await markTutorialFinished(current.owner, current.page, result);
    if (started === epoch) publish({ ...current, page: result === "completed" && current.page === "app" ? "app" : null, phase: "complete" });
  });
}

export function stopTutorial() {
  epoch++;
  replayRequest = null;
  suppressAutomaticTour = false;
  publish({ owner: null, page: null, step: 0, phase: "steps" });
}
export function stopTutorialForOwner(owner: string) {
  if (tour.owner === owner) stopTutorial();
  if (replayRequest?.owner === owner) replayRequest = null;
}
