import AsyncStorage from "@react-native-async-storage/async-storage";
import { profileScope } from "../profile/model";
import { accountOwnedStorageKeys } from "./accountDataCleanupKeys";

async function removeOwnedRegisteredUser(email: string, tallyTag: string) {
  const emailKey = email.trim().toLowerCase(), tagKey = tallyTag.trim().replace(/^@+/, "").toLowerCase();
  if (!emailKey && !tagKey) return;
  const raw = await AsyncStorage.getItem("ts_registered_users");
  if (!raw) return;
  const users: unknown = JSON.parse(raw);
  if (!Array.isArray(users)) throw new Error("Invalid local user registry.");
  const filtered = users.filter(user => {
    if (!user || typeof user !== "object") return true;
    const record = user as { email?: unknown; tallyTag?: unknown };
    const matchesEmail = emailKey && typeof record.email === "string" && record.email.trim().toLowerCase() === emailKey;
    const matchesTag = tagKey && typeof record.tallyTag === "string" && record.tallyTag.trim().replace(/^@+/, "").toLowerCase() === tagKey;
    return !matchesEmail && !matchesTag;
  });
  if (filtered.length !== users.length) await AsyncStorage.setItem("ts_registered_users", JSON.stringify(filtered));
}

async function removeOwnedSessionProfile(owner: string) {
  const raw = await AsyncStorage.getItem("ts_user");
  if (!raw) return;
  let user: unknown;
  try { user = JSON.parse(raw); } catch { return; }
  if (profileScope(user as Parameters<typeof profileScope>[0]) === owner) await AsyncStorage.removeItem("ts_user");
}

export async function clearOwnedAccountStorage(owner: string, email = "", tallyTag = "") {
  const tasks = [
    AsyncStorage.getAllKeys().then(keys => AsyncStorage.multiRemove(accountOwnedStorageKeys(keys, owner, email))),
    removeOwnedRegisteredUser(email, tallyTag),
    removeOwnedSessionProfile(owner),
  ];
  const results = await Promise.allSettled(tasks);
  if (results.some(result => result.status === "rejected")) throw new Error("Some account-scoped local storage could not be cleared.");
}
