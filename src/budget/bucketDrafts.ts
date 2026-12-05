import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireAccountContext } from '../accountContext';
import { persistAccountData } from '../security/accountDataGuard';
import { validateBucketPlan, type BucketDraft, type BucketPlan } from './buckets';

export const bucketDraftsKey = (owner: string) => 'ts_bucket_drafts_v1_' + encodeURIComponent(owner);
let queue: Promise<unknown> = Promise.resolve();
export async function loadBucketDrafts(owner: string): Promise<BucketDraft[]> {
  requireAccountContext(owner);
  const raw = await AsyncStorage.getItem(bucketDraftsKey(owner));
  requireAccountContext(owner);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Could not read your budget drafts.');
  const ids = new Set<string>();
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || ids.has(item.id) || item.status !== 'unfunded' || !Number.isFinite(Date.parse(item.updatedAt))) throw new Error('Could not read your budget drafts.');
    validateBucketPlan(item); ids.add(item.id);
  }
  return parsed;
}
function change(owner: string, update: (drafts: BucketDraft[]) => BucketDraft[]) {
  const result = queue.then(async () => {
    const drafts = update(await loadBucketDrafts(owner));
    requireAccountContext(owner);
    await persistAccountData(owner, () => AsyncStorage.setItem(bucketDraftsKey(owner), JSON.stringify(drafts)));
    requireAccountContext(owner);
    return drafts;
  });
  queue = result.catch(() => {});
  return result;
}
export function saveBucketDraft(owner: string, id: string, plan: BucketPlan) {
  // Stable screen draft id makes repeated saves an update, never duplicate drafts.
  return change(owner, drafts => {
    validateBucketPlan(plan);
    if (!id) throw new Error('This draft has no identifier.');
    const draft: BucketDraft = { ...plan, name: plan.name.trim(), id, status: 'unfunded', updatedAt: new Date().toISOString() };
    return [...drafts.filter(item => item.id !== id), draft];
  });
}
export function deleteBucketDraft(owner: string, id: string) { return change(owner, drafts => drafts.filter(item => item.id !== id)); }
