import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { assertAccountDataWritable, persistAccountData } from "./accountDataGuard";
export type PendingSignup = { fullName: string; tallyTag: string; phoneNumber: string; email: string };
const key = "ts_pending_signup_secure_v1";
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
export async function savePendingSignup(value: PendingSignup) {
  const owner = "signup:" + value.email.trim().toLowerCase();
  assertAccountDataWritable(owner);
  if (!await SecureStore.isAvailableAsync()) throw new Error("Secure signup is available in the mobile app. Please continue there.");
  await persistAccountData(owner, async () => {
    await SecureStore.setItemAsync(key, JSON.stringify({ fullName: value.fullName, tallyTag: value.tallyTag, phoneNumber: value.phoneNumber, email: value.email }), options);
    await AsyncStorage.removeItem("ts_pending_signup");
  });
}
export async function readPendingSignup(): Promise<PendingSignup | null> {
  const raw = await SecureStore.getItemAsync(key, options);
  if (raw) {
    const value = JSON.parse(raw);
    if (!value || typeof value.email !== "string") throw new Error("Restart account setup to continue.");
    if (typeof value.password === "string") {
      await SecureStore.deleteItemAsync(key, options);
      throw new Error("Your saved sign-up needs a fresh password. Sign in or create your account again.");
    }
    assertAccountDataWritable("signup:" + value.email.trim().toLowerCase());
    return { fullName: typeof value.fullName === "string" ? value.fullName : "", tallyTag: typeof value.tallyTag === "string" ? value.tallyTag : "", phoneNumber: typeof value.phoneNumber === "string" ? value.phoneNumber : "", email: value.email };
  }
  const legacy = await AsyncStorage.getItem("ts_pending_signup");
  if (!legacy) return null;
  const value = JSON.parse(legacy);
  if (!value || typeof value.email !== "string") throw new Error("Restart account setup to continue.");
  if (typeof value.password === "string") {
    await AsyncStorage.removeItem("ts_pending_signup");
    throw new Error("Your saved sign-up needs a fresh password. Sign in or create your account again.");
  }
  assertAccountDataWritable("signup:" + value.email.trim().toLowerCase());
  await savePendingSignup(value);
  return value;
}
export async function clearPendingSignup() { await SecureStore.deleteItemAsync(key, options); await AsyncStorage.removeItem("ts_pending_signup"); }
export async function clearPendingSignupForEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  let removed = false;
  const raw = await SecureStore.getItemAsync(key, options);
  if (raw) {
    const secureValue = JSON.parse(raw);
    if (secureValue && typeof secureValue.email === "string" && secureValue.email.trim().toLowerCase() === normalized) {
      await SecureStore.deleteItemAsync(key, options);
      removed = true;
    }
  }
  const legacy = await AsyncStorage.getItem("ts_pending_signup");
  if (legacy) {
    const legacyValue = JSON.parse(legacy);
    if (legacyValue && typeof legacyValue.email === "string" && legacyValue.email.trim().toLowerCase() === normalized) {
      await AsyncStorage.removeItem("ts_pending_signup");
      removed = true;
    }
  }
  return removed;
}
