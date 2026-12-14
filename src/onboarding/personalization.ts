import { parseDateKey } from "../dates/selection";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { assertAccountDataWritable, persistAccountData } from "../security/accountDataGuard";
export type SetupStage = "birthday" | "job" | "goals" | "pin" | "complete";
export type Personalization = { version: 2; goals: string[]; dateOfBirth?: string; employment: string | null; stage: SetupStage; completed: boolean };
export const emptyPersonalization: Personalization = { version: 2, goals: [], employment: null, stage: "birthday", completed: false };
const prefix = "ts_personalization_v1_";
const snapshots = new Map<string, Personalization>();
const pending = new Map<string, Promise<Personalization>>();
const queues = new Map<string, Promise<unknown>>();
const savedOwners = new Set<string>();
const listeners = new Set<() => void>();
export const draftOwner = (email: string) => "signup:" + email.trim().toLowerCase();
export const personalizationKey = (owner: string) => prefix + encodeURIComponent(owner);
export const subscribePersonalization = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getPersonalization = (owner: string | null) => owner ? snapshots.get(owner) || emptyPersonalization : emptyPersonalization;
export function clearPersonalizationOwner(owner: string) {
  snapshots.delete(owner);
  pending.delete(owner);
  savedOwners.delete(owner);
  listeners.forEach(fn => fn());
}
export const hasSavedPersonalization = (owner: string | null) => !!owner && savedOwners.has(owner);
function parse(raw: string): Personalization {
  const value = JSON.parse(raw);
  if (![1, 2].includes(value?.version) || !Array.isArray(value.goals)) throw new Error("Couldn't read your saved preferences.");
  const savedStage = ["birthday", "goals", "job", "pin", "complete"].includes(value.stage) ? value.stage as SetupStage : "job";
  const stage = value.version === 1 && (savedStage === "goals" || savedStage === "job") ? "job" : savedStage;
  return { version: 2, goals: value.goals.filter((v: unknown) => typeof v === "string"), employment: typeof value.employment === "string" ? value.employment : null,
    ...(parseDateKey(value.dateOfBirth) ? { dateOfBirth: value.dateOfBirth } : {}), stage, completed: value.completed === true };
}
function publish(owner: string, value: Personalization, saved: boolean) {
  snapshots.set(owner, value);
  if (saved) savedOwners.add(owner); else savedOwners.delete(owner);
  listeners.forEach(fn => fn());
  return value;
}
export function loadPersonalization(owner: string): Promise<Personalization> {
  assertAccountDataWritable(owner);
  if (snapshots.has(owner)) return Promise.resolve(snapshots.get(owner)!);
  if (pending.has(owner)) return pending.get(owner)!;
  const job = (async () => {
    const raw = await AsyncStorage.getItem(personalizationKey(owner));
    assertAccountDataWritable(owner);
    if (raw) return publish(owner, parse(raw), true);
    // Legacy device-wide answers lack trustworthy ownership metadata. Keep them
    // untouched rather than applying another person's preferences to this account.
    assertAccountDataWritable(owner);
    return publish(owner, { ...emptyPersonalization, goals: [] }, false);
  })();
  pending.set(owner, job); void job.finally(() => pending.delete(owner)).catch(() => {}); return job;
}
export function savePersonalization(owner: string, patch: Partial<Omit<Personalization, "version">>) {
  if (!owner) return Promise.reject(new Error("Your setup is still loading. Please try again."));
  const job = (queues.get(owner) || Promise.resolve()).catch(() => {}).then(async () => {
    if (patch.dateOfBirth !== undefined) {
      const date = parseDateKey(patch.dateOfBirth);
      const today = new Date(); today.setHours(23, 59, 59, 999);
      if (!date || date > today || date.getFullYear() < 1900) throw new Error("Choose a valid date of birth.");
    }
    const value = { ...await loadPersonalization(owner), ...patch, version: 2 as const };
    await persistAccountData(owner, () => AsyncStorage.setItem(personalizationKey(owner), JSON.stringify(value)));
    assertAccountDataWritable(owner);
    return publish(owner, value, true);
  });
  queues.set(owner, job); return job;
}
export async function claimPersonalizationDraft(email: string, owner: string): Promise<boolean> {
  const source = draftOwner(email);
  const [targetValue, draft] = await Promise.all([loadPersonalization(owner), loadPersonalization(source)]);
  if (hasSavedPersonalization(owner)) return !targetValue.completed;
  if (!hasSavedPersonalization(source)) return false;
  await savePersonalization(owner, {
    goals: draft.goals,
    employment: draft.employment,
    ...(draft.dateOfBirth ? { dateOfBirth: draft.dateOfBirth } : {}),
    stage: draft.stage,
    completed: false,
  });
  await AsyncStorage.removeItem(personalizationKey(source));
  clearPersonalizationOwner(source);
  return true;
}
export async function finishPersonalization(email: string, owner: string) {
  const draft = await loadPersonalization(draftOwner(email));
  const existing = await AsyncStorage.getItem(personalizationKey(owner));
  await savePersonalization(owner, { ...(existing ? {} : { goals: draft.goals, employment: draft.employment, ...(draft.dateOfBirth ? { dateOfBirth: draft.dateOfBirth } : {}) }), completed: true, stage: "complete" });
}
export function firstStepForGoals(goals: readonly string[]) {
  if (goals[0] === "save_money") return { title: "Start with a savings goal", copy: "Choose a goal that matters to you. Build it at your own pace.", route: "/savingsprogress" };
  if (goals[0] === "stick_to_budget") return { title: "Give your spending a plan", copy: "Set a budget when you're ready. Your limits stay yours to choose.", route: "/budgetspending" };
  return { title: "Start with your spending", copy: "Record an expense or explore your transaction history.", route: "/(tabs)/expenses" };
}
