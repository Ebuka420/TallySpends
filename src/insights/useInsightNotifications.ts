import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { getTransactionFeedSnapshot, subscribeTransactionFeed } from '../transactions/feed';
import { getWalletSnapshot, subscribeWallet } from '../budget/repository';
import { getProfileSnapshot, subscribeProfile } from '../profile/repository';
import { usePreferences } from '../settings';
import { deliverInsightNotification } from '../notifications/repository';
import { financialIntelligence } from './intelligence';

/** Reuses loaded, owner-scoped data. No additional requests, permission prompts or background jobs. */
export function useInsightNotifications(unlocked: boolean) {
  const feed = useSyncExternalStore(subscribeTransactionFeed, getTransactionFeedSnapshot, getTransactionFeedSnapshot);
  const wallet = useSyncExternalStore(subscribeWallet, getWalletSnapshot, getWalletSnapshot);
  const profile = useSyncExternalStore(subscribeProfile, getProfileSnapshot, getProfileSnapshot);
  const preferences = usePreferences();
  const enabled = unlocked && preferences.loaded && preferences.values.showInsights && !preferences.values.privateMode &&
    !!profile.scope && feed.owner === profile.scope && feed.state === 'ready';
  const result = useMemo(() => enabled ? financialIntelligence({ transactions: feed.transactions,
    budgets: wallet?.userId === profile.scope && !wallet?.planningErrors?.budget ? wallet?.budgets : undefined,
  }) : null, [enabled, feed.transactions, wallet, profile.scope]);
  useEffect(() => {
    const owner = profile.scope;
    if (!enabled || !owner || !result) return;
    let active = true;
    void deliverInsightNotification(owner, result, () => active && getProfileSnapshot().scope === owner);
    return () => { active = false; };
  }, [enabled, profile.scope, result]);
}
