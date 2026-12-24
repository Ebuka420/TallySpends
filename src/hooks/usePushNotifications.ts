import { notificationTarget } from "../notifications/navigation";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import { registerForPushNotificationsAsync, syncPushTokenWithBackend } from "../services/pushNotificationService";
import { getProfileSnapshot, subscribeProfile } from "../profile/repository";
import { useInsightNotifications } from '../insights/useInsightNotifications';

export interface UsePushNotificationsResult {
  expoPushToken: string | null;
  notification: Notifications.Notification | null;
  isRegistered: boolean;
}

/**
 * Custom hook to register, receive, and route Expo Push Notifications.
 * Integrates directly with Expo Router for deep linking.
 */
export function usePushNotifications(unlocked = false): UsePushNotificationsResult {
  useInsightNotifications(unlocked);
  const router = useRouter();
  const account = useSyncExternalStore(subscribeProfile, getProfileSnapshot, getProfileSnapshot);
  const [expoPushToken, setExpoPushToken] = useState<string | null>(null);
  const [notification, setNotification] = useState<Notifications.Notification | null>(null);
  const [isRegistered, setIsRegistered] = useState(false);

  const notificationListener = useRef<Notifications.EventSubscription | null>(null);
  const responseListener = useRef<Notifications.EventSubscription | null>(null);

  useEffect(() => {
    void Promise.resolve().then(() => { setIsRegistered(false); setExpoPushToken(null); });
    const scope = account.scope;
    if (!unlocked || Platform.OS === "web" || !scope || !account.token) return;
    let active = true;
    let busy = false;
    let controller: AbortController | null = null;
    const sync = async () => {
      if (!active || busy || AppState.currentState !== "active") return;
      busy = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 20000);
      try {
        const token = await registerForPushNotificationsAsync();
        if (!active || controller.signal.aborted || getProfileSnapshot().scope !== scope) return;
        setExpoPushToken(token);
        const registered = token ? await syncPushTokenWithBackend(token, controller.signal, scope) : false;
        if (active) setIsRegistered(registered);
      } catch { if (active) setIsRegistered(false); }
      finally { clearTimeout(timeout); busy = false; }
    };
    void sync();
    const resume = AppState.addEventListener("change", state => { if (state === "active") void sync(); });
    // Native token rotation requires obtaining a fresh Expo token, not sending
    // the APNs/FCM token to an endpoint that expects an Expo token.
    const rotation = Notifications.addPushTokenListener(() => { void sync(); });
    return () => { active = false; controller?.abort(); resume.remove(); rotation.remove(); };
  }, [account.scope, account.token, unlocked]);

  useEffect(() => {
    void Promise.resolve().then(() => setNotification(null));
    if (Platform.OS === "web" || !unlocked || !account.scope) return;
    let active = true;
    const owner = account.scope;
    const handle = (response: Notifications.NotificationResponse | null) => {
      if (!response || !active || getProfileSnapshot().scope !== owner) return;
      const target = notificationTarget(response.notification.request.content.data, owner);
      if (target) router.push(target);
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    };
    notificationListener.current = Notifications.addNotificationReceivedListener(incoming => {
      if (active && getProfileSnapshot().scope === owner && incoming.request.content.data?.ownerScope === owner) setNotification(incoming);
    });
    responseListener.current = Notifications.addNotificationResponseReceivedListener(handle);
    void Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
    return () => { active = false; notificationListener.current?.remove(); responseListener.current?.remove(); };
  }, [router, account.scope, unlocked]);

  return {
    expoPushToken,
    notification,
    isRegistered,
  };
}
