import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useApi } from '../useApi';
import { requireAccountContext } from '../accountContext';
import { loadBucketDrafts } from './bucketDrafts';
import { bucketService } from './bucketService';
import { validateBucketSnapshot, type BucketDraft, type BucketSnapshot } from './buckets';

type State = { owner: string | null; snapshot: BucketSnapshot | null; drafts: BucketDraft[]; loading: boolean; error: string | null };
const empty: State = { owner: null, snapshot: null, drafts: [], loading: true, error: null };
export function useBuckets() {
  const { owner } = useApi(), generation = useRef(0);
  const [stored, setStored] = useState<State>(empty);
  const reload = useCallback(async () => {
    const version = ++generation.current;
    if (!owner) { setStored({ ...empty, loading: false, error: 'Sign in to view your budgets.' }); return; }
    setStored({ ...empty, owner });
    try {
      const [drafts, snapshot] = await Promise.all([loadBucketDrafts(owner), bucketService.read()]);
      requireAccountContext(owner);
      if (snapshot) validateBucketSnapshot(snapshot, owner);
      if (generation.current === version) setStored({ owner, drafts, snapshot, loading: false, error: null });
    } catch (error) {
      if (generation.current === version) setStored({ ...empty, owner, loading: false, error: error instanceof Error ? error.message : 'Could not load your budgets.' });
    }
  }, [owner]);
  useFocusEffect(useCallback(() => { void reload(); return () => { generation.current++; }; }, [reload]));
  return { ...(stored.owner === owner ? stored : empty), owner, reload, fundingAvailable: bucketService.available };
}
