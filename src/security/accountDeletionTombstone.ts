import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";

const PREFIX = "ts_deleted_account_v1_";
const SECURE_KEY_PREFIX = "ts_deleted_account_secure_v1_";
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const key = async (prefix: string, owner: string) => prefix + await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, owner);

export async function persistAccountDeletionTombstone(owner: string) {
  const [storageKey, secureKey] = await Promise.all([key(PREFIX, owner), key(SECURE_KEY_PREFIX, owner)]);
  const secureTask = SecureStore.isAvailableAsync().then(available => available
    ? SecureStore.setItemAsync(secureKey, "deleted", options)
    : Promise.resolve());
  const results = await Promise.allSettled([
    AsyncStorage.setItem(storageKey, "deleted"),
    secureTask,
  ]);
  if (results.every(result => result.status === "rejected")) throw new Error("Could not persist the account deletion safety marker.");
}

export async function isAccountDeletionTombstoned(owner: string) {
  const [storageKey, secureKey] = await Promise.all([key(PREFIX, owner), key(SECURE_KEY_PREFIX, owner)]);
  const secureRead = SecureStore.isAvailableAsync().then(available => available
    ? SecureStore.getItemAsync(secureKey, options)
    : Promise.resolve(null));
  const results = await Promise.allSettled([
    AsyncStorage.getItem(storageKey),
    secureRead,
  ]);
  if (results.some(result => result.status === "fulfilled" && result.value === "deleted")) return true;
  if (results.some(result => result.status === "rejected")) throw new Error("Could not verify the account deletion safety marker.");
  return false;
}
