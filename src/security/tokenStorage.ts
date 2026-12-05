import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { profileScope } from "../profile/model";
import { markAccountDeleted } from "./accountDataGuard";
import { isAccountDeletionTombstoned } from "./accountDeletionTombstone";

export type StoredSessionTokens = { token: string | null; refreshToken: string | null };
const KEY = "ts_session_secure_v1";
const STATE = "ts_session_storage_state_v1";
const LEGACY = ["ts_access_token", "ts_refresh_token"];
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
let queue: Promise<unknown> = Promise.resolve();
let webTokens: StoredSessionTokens | null = null;
let blocked = false;
function serial<T>(action: () => Promise<T>): Promise<T> {
  const task = queue.catch(() => {}).then(action);
  queue = task.catch(() => {});
  // Never forward native errors that could contain credential values.
  return task.catch(() => { throw new Error("Unable to access secure session storage. Unlock your device and try again."); });
}
function parse(raw: string): StoredSessionTokens | null {
  const value = JSON.parse(raw);
  if (value?.version !== 1) throw new Error("Invalid session record");
  if (value.tokens === null) return null;
  const tokens = value.tokens;
  if (!tokens || ![tokens.token, tokens.refreshToken].every(v => v === null || (typeof v === "string" && v.length > 0))) throw new Error("Invalid session record");
  return { token: tokens.token, refreshToken: tokens.refreshToken };
}
async function persist(tokens: StoredSessionTokens | null) {
  if (!(await SecureStore.isAvailableAsync())) throw new Error("Secure storage unavailable");
  const raw = JSON.stringify({ version: 1, tokens });
  await SecureStore.setItemAsync(KEY, raw, options);
  if (await SecureStore.getItemAsync(KEY, options) !== raw) throw new Error("Session storage verification failed");
}
async function cleanupLegacy() {
  // A failed cleanup is retried on the next read. The secure record remains authoritative.
  try { await AsyncStorage.multiRemove(LEGACY); } catch { /* No plaintext fallback. */ }
}
export function readStoredSessionTokens(): Promise<StoredSessionTokens | null> {
  return serial(async () => {
    const rawUser = await AsyncStorage.getItem("ts_user");
    let owner: string | null = null;
    try { owner = rawUser ? profileScope(JSON.parse(rawUser)) : null; } catch { owner = null; }
    if (owner && await isAccountDeletionTombstoned(owner)) {
      markAccountDeleted(owner);
      blocked = true;
      let failed = false;
      try { await AsyncStorage.setItem(STATE, "blocked"); } catch { failed = true; }
      try { if (Platform.OS !== "web") await persist(null); else webTokens = null; } catch { failed = true; }
      await cleanupLegacy();
      try { await AsyncStorage.removeItem("ts_user"); } catch { failed = true; }
      if (failed) throw new Error("Deleted account credentials could not be fully cleared.");
      return null;
    }
    if (blocked) { await cleanupLegacy(); return null; }
    if (Platform.OS === "web") { await cleanupLegacy(); return webTokens; }
    const state = await AsyncStorage.getItem(STATE);
    if (state === "blocked") { await cleanupLegacy(); return null; }
    if (!(await SecureStore.isAvailableAsync())) throw new Error("Secure storage unavailable");
    const raw = await SecureStore.getItemAsync(KEY, options);
    if (raw !== null) {
      const tokens = parse(raw);
      await AsyncStorage.setItem(STATE, "ready");
      await cleanupLegacy();
      return tokens;
    }
    // Once migrated, a missing vault must never revive a legacy copy or backup.
    if (state !== null) { await cleanupLegacy(); return null; }
    const legacy = await AsyncStorage.multiGet(LEGACY);
    const tokens = legacy[0][1] || legacy[1][1]
      ? { token: legacy[0][1] || null, refreshToken: legacy[1][1] || null } : null;
    // Preserve the legacy session until the complete secure record is verified.
    await persist(tokens);
    await AsyncStorage.setItem(STATE, "ready");
    await cleanupLegacy();
    return tokens;
  });
}
export function writeStoredSessionTokens(tokens: StoredSessionTokens): Promise<void> {
  const copy = { ...tokens };
  return serial(async () => {
    if (Platform.OS === "web") { webTokens = copy; blocked = false; await cleanupLegacy(); return; }
    // A crash during rotation/account switching must not restore the previous pair.
    blocked = true;
    await AsyncStorage.setItem(STATE, "blocked");
    await persist(copy);
    await AsyncStorage.setItem(STATE, "ready");
    blocked = false;
    await cleanupLegacy();
  });
}
export function clearStoredSessionTokens(): Promise<void> {
  blocked = true;
  webTokens = null;
  return serial(async () => {
    blocked = true;
    // Persist revocation before deleting credentials; retain a secure tombstone.
    let failed = false;
    try { await AsyncStorage.setItem(STATE, "blocked"); } catch { failed = true; }
    // Try both stores even if one is unavailable; either fence prevents revival.
    try { if (Platform.OS !== "web") await persist(null); } catch { failed = true; }
    await cleanupLegacy();
    if (failed) throw new Error("Session revocation could not be fully persisted");
  });
}
