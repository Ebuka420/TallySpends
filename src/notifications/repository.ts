import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NotificationItem } from '../store';
import { persistAccountData } from '../security/accountDataGuard';
import { decodeInbox } from './inbox';
import { nextInsightNotification } from '../insights/delivery';
import type { financialIntelligence } from '../insights/intelligence';
type Snapshot = { owner: string | null; items: NotificationItem[]; loading: boolean; error: string | null };
let snapshot: Snapshot = { owner: null, items: [], loading: false, error: null };
let epoch = 0;
let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();
export const notificationKey = (owner: string) => 'ts_notifications_v2_' + encodeURIComponent(owner);
export const getNotifications = () => snapshot;
export function subscribeNotifications(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
const publish = (patch: Partial<Snapshot>) => { snapshot = { ...snapshot, ...patch }; listeners.forEach(listener => listener()); };
export function setNotificationOwner(owner: string | null) { if (owner !== snapshot.owner) { epoch++; publish({ owner, items: [], error: null, loading: false }); } }
export async function loadNotifications() {
  const started = epoch, owner = snapshot.owner;
  if (!owner) return;
  const job = queue.then(async () => {
    if (started !== epoch) return;
    publish({ loading: true, error: null });
    try {
      const saved = await AsyncStorage.getItem(notificationKey(owner));
      const parsed = decodeInbox(saved);
      if (started === epoch) publish({ items: parsed.items, loading: false });
    } catch { if (started === epoch) publish({ items: [], loading: false, error: "Couldn't load your saved notifications." }); }
  });
  queue = job.catch(() => {}); return job;
}
export function changeNotifications(change: (items: NotificationItem[]) => NotificationItem[]) {
  const owner = snapshot.owner, started = epoch;
  if (!owner) return Promise.resolve();
  const job = queue.then(async () => {
    if (epoch !== started) return;
    // Read first so incoming pushes cannot overwrite an unhydrated inbox.
    const saved = await AsyncStorage.getItem(notificationKey(owner));
    if (epoch !== started) return;
    const inbox = decodeInbox(saved);
    const next = change(inbox.items);
    await persistAccountData(owner, () => AsyncStorage.setItem(notificationKey(owner), JSON.stringify({ ...inbox, items: next })));
    if (epoch === started) publish({ items: next, error: null });
  }).catch(() => { if (epoch === started) publish({ error: "Couldn't save your notifications." }); });
  queue = job; return job;
}

/** Serialised with inbox edits so rerenders and simultaneous refreshes cannot duplicate a delivery. */
export function deliverInsightNotification(owner: string, result: ReturnType<typeof financialIntelligence>, enabled: () => boolean, now = new Date()) {
  const started = epoch;
  const current = () => owner === snapshot.owner && started === epoch && enabled();
  const job = queue.then(async () => {
    if (!current()) return;
    const inbox = decodeInbox(await AsyncStorage.getItem(notificationKey(owner)));
    if (!current()) return;
    const next = nextInsightNotification(result, inbox.insightDelivery, now);
    if (!next) return;
    const items = [next.notification, ...inbox.items.filter(item => item.id !== next.notification.id)];
    await persistAccountData(owner, async () => {
      if (current()) await AsyncStorage.setItem(notificationKey(owner), JSON.stringify({ items, insightDelivery: next.delivery }));
    });
    if (current()) publish({ items, error: null });
  }).catch(() => { if (current()) publish({ error: "Couldn't save your insight notification." }); });
  queue = job;
  return job;
}
