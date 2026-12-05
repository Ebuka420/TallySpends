import { readStoredSessionTokens } from "../security/tokenStorage";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { preparePhotoUpload } from "./upload";
import { createProfileRequest } from "./api";
import { latestSessionTokens } from "../session";
import { persistAccountData } from "../security/accountDataGuard";
import { addressMatches, addressRequest, formatAddress, type ProfileAddress } from "./address";
import { cachedProfile, emptyProfile, parseProfile, profileScope, type Profile, type ProfileUser } from "./model";
let snapshot = { profile: { ...emptyProfile }, scope: null as string | null, loading: false, error: null as string | null, saving: false, uploadProgress: null as number | null, token: null as string | null, refreshToken: null as string | null };
const listeners = new Set<() => void>();
const controllers = new Set<AbortController>();
let epoch = 0;
let hydration: Promise<void> | null = null;
let lastSync = 0;
let signedOut = false;
export const getProfileSnapshot = () => snapshot;
export function subscribeProfile(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function publish(patch: Partial<typeof snapshot>) { snapshot = { ...snapshot, ...patch }; listeners.forEach(listener => listener()); }
export function publishProfileTokens(token: string, refreshToken?: string) { publish({ token, ...(refreshToken ? { refreshToken } : {}) }); }
export function publishProfileIdentity(user: ProfileUser) {
  const scope = profileScope(user);
  if (!scope) throw new Error("Couldn't identify the signed-in account.");
  if (snapshot.scope && snapshot.scope !== scope) clearProfileSession();
  publish({
    scope,
    profile: { ...snapshot.profile, ...cachedProfile(user) },
  });
}
export const accountProfileCacheKey = (scope: string) => "ts_account_profile_v1_" + encodeURIComponent(scope);
export function clearProfileSession(disable = false) {
  signedOut = disable;
  epoch++; controllers.forEach(controller => controller.abort()); hydration = null; lastSync = 0;
  publish({ profile: { ...emptyProfile }, scope: null, loading: false, error: null, saving: false, uploadProgress: null, token: null, refreshToken: null });
}
async function withRequest<T>(operation: (request: ReturnType<typeof createProfileRequest>) => Promise<T>, expected: number) {
  const controller = new AbortController(); controllers.add(controller);
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const stored = await readStoredSessionTokens();
    const token = snapshot.token || stored?.token || null;
    const refreshToken = snapshot.refreshToken || stored?.refreshToken || null;
    if (epoch !== expected) throw new Error("Your account changed. Please try again.");
    return await operation(createProfileRequest({ token, refreshToken, saveTokens: async (access, refresh) => {
      if (epoch !== expected) throw new Error("Your account changed. Please try again.");
      const latest = latestSessionTokens({ token: access, refreshToken: refresh });
      if (epoch === expected) publishProfileTokens(latest.token, latest.refreshToken);
    } }, controller.signal));
  } finally { clearTimeout(timer); controllers.delete(controller); }
}
async function commit(profile: Profile, expected: number, scope: string) {
  if (epoch !== expected) throw new Error("Your account changed. Please try again.");
  // Keep residential address server-backed; don't persist it in the device cache.
  await persistAccountData(scope, () => AsyncStorage.setItem(accountProfileCacheKey(scope), JSON.stringify({ ...profile, address: "", addressDetails: null })));
  if (epoch === expected) publish({ profile });
}
export async function loadAccountProfile(force = false) {
  if (signedOut) return;
  if (hydration) return hydration;
  const started = epoch;
  const [raw, stored] = await Promise.all([AsyncStorage.getItem("ts_user"), readStoredSessionTokens()]);
  if (epoch !== started || signedOut) return;
  const storedToken = stored?.token ?? null;
  let user: ProfileUser | null = null;
  try { user = raw ? JSON.parse(raw) : null; } catch { /* An unknown owner must never inherit a cache. */ }
  const scope = storedToken || stored?.refreshToken ? profileScope(user) : null;
  if (!scope) { if (snapshot.scope) clearProfileSession(); return; }
  if (scope !== snapshot.scope) { clearProfileSession(); publish({ scope, loading: true }); }
  // Do not overwrite a newly rotated in-memory pair with a read started earlier.
  const token = snapshot.token || storedToken;
  publish({ token, refreshToken: snapshot.refreshToken || stored?.refreshToken || null });
  if (snapshot.saving) return;
  if (hydration) return hydration;
  if (!force && lastSync && Date.now() - lastSync < 30000) return;
  const expected = epoch;
  publish({ loading: true, error: null });
  const task = (async () => {
    try {
      if (!lastSync) {
        const rawCache = await AsyncStorage.getItem(accountProfileCacheKey(scope));
        let cached: Profile | null = null;
        try { if (rawCache) cached = cachedProfile(JSON.parse(rawCache)); } catch { /* Ignore corrupt cache. */ }
        const seeded = cached || { ...emptyProfile, ...parseProfile({ fullName: user?.fullName || "", email: user?.email || "", ...(user?.tallyTag ? { tallyTag: user.tallyTag } : {}), ...(user?.phoneNumber ? { phoneNumber: user.phoneNumber } : {}) }) };
        if (epoch !== expected) return;
        publish({ profile: seeded });
      }
      const result = await withRequest(request => request("/api/users/me"), expected);
      const fields = parseProfile(result);
      if (epoch !== expected) return;
      await commit({ ...snapshot.profile, ...fields }, expected, scope);
      lastSync = Date.now();
    } catch (error) { if (epoch === expected) publish({ error: error instanceof Error ? error.message : "Couldn't load your profile." }); }
    finally { if (epoch === expected) { publish({ loading: false }); hydration = null; } }
  })();
  hydration = task;
  return task;
}
type ProfilePatch = Partial<Omit<Profile, "address" | "addressDetails">> & { address?: ProfileAddress };
export async function updateAccountProfile(patch: ProfilePatch, photo?: { uri: string; name: string; type: string; width?: number; height?: number }, expectedScope = snapshot.scope) {
  const scope = snapshot.scope;
  if (!scope || scope !== expectedScope) throw new Error("Your account changed. Sign in again before updating your profile.");
  if (snapshot.loading) throw new Error("Your profile is still loading. Please try again in a moment.");
  if (snapshot.saving) throw new Error("Please wait for your current profile change to finish.");
  const expected = epoch;
  publish({ saving: true, error: null });
  try {
    if ("email" in patch || "tallyTag" in patch) throw new Error("Changing email or TallyTag isn't supported by the backend yet. Your account details have not changed.");
    if (Object.keys(patch).some(key => !["fullName", "phoneNumber", "avatarUrl", "address", "defaultCurrency"].includes(key))) throw new Error("These profile fields are not supported. No device-only change has been saved.");
    if (patch.defaultCurrency !== undefined) {
      const currency = patch.defaultCurrency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) throw new Error("Default currency must be a three-letter currency code.");
      patch.defaultCurrency = currency;
    }
    if (typeof patch.avatarUrl === "string" && patch.avatarUrl !== "") {
      try {
        const url = new URL(patch.avatarUrl);
        if (url.protocol !== "https:" || url.username || url.password) throw new Error();
      } catch {
        throw new Error("Profile photo URL is invalid.");
      }
    }
    const address = "address" in patch ? addressRequest(patch.address!) : undefined;
    if (photo || "fullName" in patch || "phoneNumber" in patch || "avatarUrl" in patch || "address" in patch || "defaultCurrency" in patch) {
      await withRequest(async request => {
        if (photo) {
          publish({ uploadProgress: 15 });
          const body = await preparePhotoUpload(photo);
          publish({ uploadProgress: 45 });
          await request("/api/users/me/avatar", { method: "POST", body });
          publish({ uploadProgress: 85 });
        } else {
          const body = { ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}), ...(patch.phoneNumber !== undefined ? { phoneNumber: patch.phoneNumber } : {}), ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl } : {}), ...(patch.defaultCurrency !== undefined ? { defaultCurrency: patch.defaultCurrency } : {}), ...(address ? { address } : {}) };
          await request("/api/users/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        }
        let refreshed: unknown;
        try { refreshed = await request("/api/users/me"); }
        catch (error) {
          if (photo) throw new Error("The upload was accepted, but your updated profile couldn't be loaded. Refresh your profile before uploading again.");
          if (address) throw new Error("The address update was accepted, but your profile couldn't be reloaded to confirm it. Refresh your profile before trying again.");
          throw error;
        }
        const fields = parseProfile(refreshed);
        if (photo && !fields.avatarUrl) throw new Error("The upload was accepted, but the backend hasn't returned your saved photo URL. Refresh your profile before uploading again.");
        if (address && !(fields.addressDetails ? addressMatches(fields.addressDetails, address) : fields.address === formatAddress(address))) {
          throw new Error("The server hasn't returned the saved address yet. Refresh your profile to confirm the update.");
        }
        if (patch.fullName !== undefined && fields.fullName !== patch.fullName || patch.phoneNumber !== undefined && fields.phoneNumber !== patch.phoneNumber) throw new Error("The server hasn't confirmed your profile change yet. Refresh your profile and try again.");
        await commit({ ...snapshot.profile, ...fields }, expected, scope);
      }, expected);
    } else throw new Error("These profile fields are not supported by the backend sync contract yet. No device-only change has been saved.");
  } catch (error) { if (epoch === expected) publish({ error: error instanceof Error ? error.message : "Couldn't save your profile." }); throw error; }
  finally { if (epoch === expected) publish({ saving: false, uploadProgress: null }); }
}
