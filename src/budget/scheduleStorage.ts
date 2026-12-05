import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireAccountContext } from '../accountContext';
import { persistAccountData } from '../security/accountDataGuard';
import { validSchedule, type PlanSchedule } from './schedule';

export const scheduleStorageKey = (owner: string) => 'ts_plan_schedules_v1_' + encodeURIComponent(owner);
let queue: Promise<unknown> = Promise.resolve();
async function read(owner: string): Promise<Record<string, PlanSchedule>> {
  requireAccountContext(owner);
  const raw = await AsyncStorage.getItem(scheduleStorageKey(owner));
  requireAccountContext(owner);
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Could not read saved planning schedules.');
  return Object.fromEntries(Object.entries(parsed).filter(([, value]) => validSchedule(value)));
}
export async function loadPlanSchedule(owner: string, id: string) { return (await read(owner))[id] ?? null; }
export function savePlanSchedule(owner: string, id: string, schedule: PlanSchedule) {
  if (!id || !validSchedule(schedule)) return Promise.reject(new Error('Check your planning schedule.'));
  const operation = queue.then(async () => {
    const entries = await read(owner);
    requireAccountContext(owner);
    await persistAccountData(owner, () => AsyncStorage.setItem(scheduleStorageKey(owner), JSON.stringify({ ...entries, [id]: schedule })));
    requireAccountContext(owner);
  });
  queue = operation.catch(() => {});
  return operation;
}
