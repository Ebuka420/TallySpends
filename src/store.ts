import { getPersonalization, hasSavedPersonalization, loadPersonalization, savePersonalization, subscribePersonalization } from "./onboarding/personalization";
import { readStoredSessionTokens } from "./security/tokenStorage";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { saveAccessOnlySession, beginSession, expireSession, saveSessionTokens, sessionHasExpired, subscribeSessionExpired } from "./session";
import { clearLocalPushState } from "./services/pushNotificationService";
import { clearSmsTrackingForOwner, disableSmsTracking } from "./transactions/smsSync";
import { createPin, readPin } from "./security/pin";
import { profileScope } from "./profile/model";
import { enrollFirstTimeUser } from "./coach/tutorials";
import { useNavigation } from "expo-router";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { clearProfileSession, getProfileSnapshot, loadAccountProfile, publishProfileIdentity, publishProfileTokens, subscribeProfile, updateAccountProfile } from "./profile/repository";
import type { ProfileUser } from "./profile/model";
import type { ProfileAddress } from "./profile/address";
import { Alert, AppState, useColorScheme } from "react-native";
import { getNotifications, subscribeNotifications, setNotificationOwner, loadNotifications, changeNotifications } from "./notifications/repository";
import { operationId, runBudgetCommand, runPlanCommand, deleteWalletTransaction, editWalletTransaction, getWalletSnapshot, loadWallet, resetWallet, saveWalletTransaction, subscribeWallet, setWalletOwner } from "./budget/repository";
import { type Wallet } from "./budget/ledger";
import { createBankRequest } from "./banking/backend";
import { clearTransactionFeed, getTransactionFeedSnapshot, refreshTransactionFeed, subscribeTransactionFeed } from "./transactions/feed";
import type { ThemeMode } from "./theme";
import { useAppearance, hydrateAppearance, setThemePreference, setDarkModePreference } from "./appearance";
import { useVisualTheme } from "./ThemeExperience";
import { getThemePalette } from "./theme";
import { assertAccountDataWritable, hasAccountDeletionInProgress, markAccountDeleted, persistAccountData } from "./security/accountDataGuard";
import { isAccountDeletionTombstoned } from "./security/accountDeletionTombstone";
import { cleanupDeletedAccount } from "./security/accountDataCleanup";
import { confirmOnboardingSession, shouldResumeIncompleteSetupBeforePin } from "./onboarding/access";
import { createApiRequest } from "./network";



const TAB_BAR_OPACITY_STORAGE_KEY = "ts_tab_bar_opacity";
let globalTabBarOpacity = 0.72;
const tabBarListeners = new Set<(opacity: number) => void>();
function publishTabBarOpacity(opacity: number) {
  globalTabBarOpacity = opacity;
  tabBarListeners.forEach(listener => listener(opacity));
}
const DEFAULT_CUSTOM_CATEGORIES_STORAGE_KEY = "ts_custom_categories";

const USER_STORAGE_KEY = "ts_user";

const getCustomCategoriesStorageKey = (
  usernameValue: string | null | undefined,
) =>
  `${DEFAULT_CUSTOM_CATEGORIES_STORAGE_KEY}_${encodeURIComponent(usernameValue || "default")}`;

export interface NotificationItem {
  id: string;
  type: "transaction" | "alert" | "insight" | "bill" | "system";
  transactionDirection?: "incoming" | "outgoing";
  title: string;
  description: string;
  timestamp: string;
  isUnread: boolean;
  referenceId?: string;
  route?: string;
  amount?: number;
}



let globalIsAuthenticated = false;

type AuthListener = (status: boolean) => void;

let authListeners: AuthListener[] = [];

const setGlobalAuth = (status: boolean) => {
  globalIsAuthenticated = status;

  authListeners.forEach((listener) => listener(status));
};

subscribeSessionExpired(() => {
  const owner = getProfileSnapshot().scope;
  void clearLocalPushState().catch(() => {});
  if (owner) void clearSmsTrackingForOwner(owner).catch(() => { /* Cleanup marker persists for retry. */ });
  else void disableSmsTracking().catch(() => { /* Cleanup marker persists for retry. */ });
  clearProfileSession(true);
  clearTransactionFeed();
  setGlobalAuth(false);
});

setWalletOwner(getProfileSnapshot().scope);
setNotificationOwner(getProfileSnapshot().scope);
subscribeProfile(() => { setWalletOwner(getProfileSnapshot().scope); setNotificationOwner(getProfileSnapshot().scope); });

export function useAppStore() {
  const [savedBudgetWallet, setBudgetWallet] = useState<Wallet | null>(getWalletSnapshot);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const transactionFeed = useSyncExternalStore(subscribeTransactionFeed, getTransactionFeedSnapshot, getTransactionFeedSnapshot);
  const inbox = useSyncExternalStore(subscribeNotifications, getNotifications, getNotifications);
  const notifications = inbox.items, notificationsLoading = inbox.loading, notificationsError = inbox.error;
  const accountProfile = useSyncExternalStore(subscribeProfile, getProfileSnapshot, getProfileSnapshot);
  const budgetWallet = savedBudgetWallet?.userId === accountProfile.scope ? savedBudgetWallet : null;
  const budgets = Object.fromEntries((budgetWallet?.budgets || []).map(b => [b.category, b.allocatedAmount / 100]));
  const savingsGoals = budgetWallet?.savings || [];
  const { fullName: profileFullName, phoneNumber: profilePhoneNumber, email: profileEmail,
    gender: profileGender, dob: profileDob, address: profileAddress,
    avatarUrl: profileImage } = accountProfile.profile;
  const profileTallyTag = accountProfile.profile.tallyTag ? `@${accountProfile.profile.tallyTag}` : "";
  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessTokenState] = useState<string | null>(null);
  const [refreshToken, setRefreshTokenState] = useState<string | null>(null);

  const { themePreference, darkModePreference } = useAppearance();
  const systemColorScheme = useColorScheme();

  const themeMode: ThemeMode =
    darkModePreference === "system"
      ? (systemColorScheme === "dark" ? "dark" : "light")
      : darkModePreference;

  const theme = useVisualTheme(getThemePalette(themePreference, themeMode));
  const transactions = transactionFeed.owner === accountProfile.scope ? transactionFeed.transactions : [];
  const trackedBudgetSpending = Object.fromEntries((budgetWallet?.budgets || []).map(b => [b.id, b.spentAmount]));

  const [tabBarOpacity, setTabBarOpacityState] = useState(globalTabBarOpacity);
  useEffect(() => {
    tabBarListeners.add(setTabBarOpacityState);
    return () => { tabBarListeners.delete(setTabBarOpacityState); };
  }, []);

  const username = accountProfile.profile.tallyTag || accountProfile.profile.fullName;

  const [customCategories, setCustomCategoriesState] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    setCustomCategoriesState([]);
    const owner = accountProfile.scope;
    if (owner) void AsyncStorage.getItem(getCustomCategoriesStorageKey(owner)).then(raw => {
      if (!active || getProfileSnapshot().scope !== owner) return;
      try { assertAccountDataWritable(owner); } catch { return; }
      try { const parsed = raw ? JSON.parse(raw) : []; if (Array.isArray(parsed)) setCustomCategoriesState(parsed.filter(value => typeof value === "string")); } catch { /* Ignore corrupt preferences. */ }
    });
    return () => { active = false; };
  }, [accountProfile.scope]);

  const [savedCards, setSavedCards] = useState<any[]>([]);
  useEffect(() => { setSavedCards([]); }, [accountProfile.scope]);

  const [setupOwner, setSetupOwner] = useState<string | null>(null);
  const [setupError, setSetupError] = useState("");
  useEffect(() => {
    let alive = true;
    void (async () => {
      const owner = accountProfile.scope;
      if (owner) await loadPersonalization(owner);
      if (alive) { setSetupOwner(owner); setSetupError(""); }
    })().catch(() => { if (alive) setSetupError("Couldn't load your saved setup. Reopen this screen to retry."); });
    return () => { alive = false; };
  }, [accountProfile.scope]);
  const safeSetupOwner = setupOwner && setupOwner === accountProfile.scope ? setupOwner : null;
  const setupLoading = !!accountProfile.scope && !safeSetupOwner;
  const getCurrentPersonalization = useCallback(() => getPersonalization(safeSetupOwner), [safeSetupOwner]);
  const personalization = useSyncExternalStore(subscribePersonalization, getCurrentPersonalization, getCurrentPersonalization);
  const setupIncomplete = hasSavedPersonalization(safeSetupOwner) && !personalization.completed;
  const onboardingGoals = personalization.goals, employmentStatus = personalization.employment;

  const [isAuthenticated, setIsAuthenticated] = useState(globalIsAuthenticated);

  const navigation = useNavigation();

  useEffect(() => subscribeWallet((wallet) => {
    setBudgetWallet(wallet);
    setBudgetError(null);
  }), []);

  const reloadBudgetWallet = useCallback(async (force = true) => {
    const owner = getProfileSnapshot().scope;
    if (!owner) { setBudgetWallet(null); return; }
    try {
      const wallet = await loadWallet([], force);
      if (owner !== getProfileSnapshot().scope) return;
      setBudgetWallet(wallet);
      setBudgetError(null);
    } catch (error) {
      if (owner !== getProfileSnapshot().scope) return;
      setBudgetError(error instanceof Error ? error.message : 'Could not load your budgets.');
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(() => reloadBudgetWallet(false)); }, [accountProfile.scope, reloadBudgetWallet]);

  useEffect(() => {
    authListeners.push(setIsAuthenticated);

    return () => {
      authListeners = authListeners.filter(
        (listener) => listener !== setIsAuthenticated,
      );
    };
  }, []);

const loadStoredNotifications = useCallback(() => loadNotifications(), []);

const loadData = useCallback(async () => {
    try {
      const cachedUser = await AsyncStorage.getItem(USER_STORAGE_KEY);
      if (cachedUser) {
        let user: ProfileUser | null = null;
        try { user = JSON.parse(cachedUser); } catch { user = null; }
        const owner = profileScope(user);
        if (owner && await isAccountDeletionTombstoned(owner)) {
          if (!getProfileSnapshot().scope || getProfileSnapshot().scope === owner) await expireSession();
          await cleanupDeletedAccount(owner, user?.email || "", user?.tallyTag || "");
          return;
        }
      }
      await reloadBudgetWallet(false);



      await hydrateAppearance();

      const storedTabBarOpacity = await AsyncStorage.getItem(
        TAB_BAR_OPACITY_STORAGE_KEY,
      );

      const storedTokens = await readStoredSessionTokens();
      const storedAccessToken = storedTokens?.token ?? null;
      const storedRefreshToken = storedTokens?.refreshToken ?? null;
      const legacyUsers = await AsyncStorage.getItem("ts_registered_users");
      if (legacyUsers) {
        try {
          const users = JSON.parse(legacyUsers);
          if (Array.isArray(users) && users.some(user => user && typeof user === "object" && "password" in user))
            await AsyncStorage.setItem("ts_registered_users", JSON.stringify(users.map(entry => {
              if (!entry || typeof entry !== "object") return entry;
              const { password: _password, ...user } = entry; return user;
            })));
        } catch { /* A malformed legacy profile cache must not prevent session recovery. */ }
      }

      await loadAccountProfile();
      const profile = getProfileSnapshot();
      const storedCustomCategories = profile.scope
        ? await AsyncStorage.getItem(getCustomCategoriesStorageKey(profile.scope)) : null;
      const storedCards = profile.scope ? await AsyncStorage.getItem("ts_cards_v2_" + encodeURIComponent(profile.scope)) : null;
      if (profile.scope !== getProfileSnapshot().scope) return;
      if (storedTabBarOpacity !== null) {
        const parsedOpacity = Number(storedTabBarOpacity);

        if (!Number.isNaN(parsedOpacity)) {
          const clampedOpacity = Math.max(0, Math.min(1, parsedOpacity));

          publishTabBarOpacity(clampedOpacity);
        }
      }

      setAccessTokenState(profile.token ?? storedAccessToken ?? null);
      setRefreshTokenState(profile.refreshToken ?? storedRefreshToken ?? null);
      // Incomplete account setup before PIN creation must resume the signup
      // route; sessions with an existing PIN still return through the lock.
      if (!sessionHasExpired() && profile.scope && getProfileSnapshot().scope === profile.scope && (getProfileSnapshot().token || getProfileSnapshot().refreshToken)) {
        const progress = await loadPersonalization(profile.scope);
        const hasPin = !!await readPin(profile.scope);
        const setupIncomplete = hasSavedPersonalization(profile.scope) && !progress.completed;
        const setupBeforePin = shouldResumeIncompleteSetupBeforePin({ incomplete: setupIncomplete, hasPin });
        if (profile.scope === getProfileSnapshot().scope) setGlobalAuth(!setupBeforePin);
      }

      if (storedCustomCategories && profile.scope === getProfileSnapshot().scope) {
        try {
          const parsedCategories = JSON.parse(storedCustomCategories);

          if (Array.isArray(parsedCategories)) {
            setCustomCategoriesState(parsedCategories);
          }
        } catch {
          console.warn("Failed to parse custom categories");
        }
      }

      if (profile.scope === getProfileSnapshot().scope) setSavedCards(storedCards ? JSON.parse(storedCards) : []);

      await loadStoredNotifications();
    } catch {
      console.error("Failed to load store data");
    } finally {
      setLoading(false);
    }
  }, [reloadBudgetWallet, loadStoredNotifications]);

  useEffect(() => {
    const unsubscribe = navigation.addListener("focus", () => {
      loadData();
    });

    void Promise.resolve().then(loadData);

    return unsubscribe;
  }, [navigation, loadData]);

  const login = useCallback(
    async (
      accessToken?: string,
      refreshToken?: string,
      user?: ProfileUser,
      options: { activate?: boolean } = {},
    ) => {
      const userOwner = user ? profileScope(user) : null;
      if (hasAccountDeletionInProgress()) throw new Error("Account deletion is in progress. Please wait before signing in again.");
      if (user) assertAccountDataWritable(userOwner || "");
      if (userOwner && await isAccountDeletionTombstoned(userOwner)) {
        markAccountDeleted(userOwner);
        throw new Error("This account has been deleted.");
      }
      if (user) { await disableSmsTracking(); await clearLocalPushState(); await beginSession(); clearProfileSession(); }
      else if (sessionHasExpired()) throw new Error("Your session has expired. Sign in again.");
      if (accessToken && refreshToken) {
        const tokens = { token: accessToken, refreshToken };
        const save = () => saveSessionTokens(tokens);
        const current = userOwner ? await persistAccountData(userOwner, save) : await save();
        accessToken = current.token; refreshToken = current.refreshToken;
      }
      if (accessToken) {
        if (!refreshToken) {
          const token = accessToken;
          const save = () => saveAccessOnlySession(token);
          if (userOwner) await persistAccountData(userOwner, save);
          else await save();
        }
        setAccessTokenState(accessToken);
      }

      if (refreshToken) {
        setRefreshTokenState(refreshToken);
      } else if (user) {
        setRefreshTokenState(null);
      }
      if (accessToken) publishProfileTokens(accessToken, refreshToken);

      if (user) {
        const owner = userOwner;
        if (!owner) throw new Error("Couldn't identify the signed-in account.");
        await persistAccountData(owner, () => AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user)));
        publishProfileIdentity(user);
        await loadPersonalization(owner);
        setSetupOwner(owner);
        setSetupError("");
        void loadAccountProfile(true);
      }

      if (options.activate !== false) setGlobalAuth(true);
    },
    [],
  );

  const logout = useCallback(async () => {
    await expireSession();
    clearProfileSession(true);
    setAccessTokenState(null);
    setRefreshTokenState(null);

    await AsyncStorage.removeItem(USER_STORAGE_KEY);

    setGlobalAuth(false);
  }, []);

  const reloadTransactions = useCallback(async (force = true, externalSignal?: AbortSignal) => {
    const owner = accountProfile.scope;
    const currentToken = accountProfile.token || accessToken;
    const currentRefreshToken = accountProfile.refreshToken || refreshToken;
    if (!isAuthenticated || !owner || (!currentToken && !currentRefreshToken)) throw new Error("Sign in again to refresh transaction history.");
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (externalSignal?.aborted) controller.abort();
    else externalSignal?.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const request = createBankRequest({ token: currentToken, refreshToken: currentRefreshToken,
        saveTokens: async (nextToken, nextRefreshToken) => { await login(nextToken, nextRefreshToken); } }, controller.signal);
      const records = await refreshTransactionFeed(owner, request, force);
      if (force) await reloadBudgetWallet(true);
      return records;
    } finally {
      clearTimeout(timeout);
      externalSignal?.removeEventListener("abort", abort);
    }
  }, [accountProfile.scope, accountProfile.token, accountProfile.refreshToken, accessToken, refreshToken, isAuthenticated, login, reloadBudgetWallet]);

  useEffect(() => {
    if (!isAuthenticated || !accountProfile.scope) {
      clearTransactionFeed();
      return;
    }
    const sync = () => { void reloadTransactions(false).catch(() => {}); };
    sync();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") sync(); });
    return () => subscription.remove();
  }, [isAuthenticated, accountProfile.scope, reloadTransactions]);

  const setTabBarOpacity = useCallback(async (opacity: number) => {
    const nextOpacity = Math.max(0.45, Math.min(0.98, opacity));

    await AsyncStorage.setItem(
      TAB_BAR_OPACITY_STORAGE_KEY,
      String(nextOpacity),
    );
    publishTabBarOpacity(nextOpacity);
  }, []);

  const validateOnboardingSession = useCallback(async () => {
    const snapshot = getProfileSnapshot();
    const owner = snapshot.scope;
    if (!owner || (!snapshot.token && !snapshot.refreshToken)) throw new Error("Your session expired. Sign in again to continue setup.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const request = createApiRequest({
        token: snapshot.token,
        refreshToken: snapshot.refreshToken,
        saveTokens: async (token, refresh) => {
          if (getProfileSnapshot().scope !== owner) throw new Error("Your account changed. Please sign in again.");
          await login(token, refresh, undefined, { activate: globalIsAuthenticated });
        },
      }, controller.signal);
      await confirmOnboardingSession(owner, () => getProfileSnapshot().scope, request);
    } finally {
      clearTimeout(timeout);
    }
  }, [login]);

  const preferencesReady = !!safeSetupOwner && (setupIncomplete || isAuthenticated);
  const savePreferences = async (patch: { goals: string[] } | { employment: string | null }) => {
    if (!safeSetupOwner || !preferencesReady) throw new Error("Sign in again to update your preferences.");
    await validateOnboardingSession();
    // Returning accounts without a saved setup must stay out of first-time onboarding.
    await savePersonalization(safeSetupOwner, setupIncomplete ? patch : { ...patch, completed: true, stage: "complete" });
  };

  const setUsername = useCallback(async (value: string) => { await updateAccountProfile({ tallyTag: value.replace(/^@+/, "").trim() }, undefined, accountProfile.scope); }, [accountProfile.scope]);
  const setProfileFullName = useCallback(async (value: string) => { await updateAccountProfile({ fullName: value }, undefined, accountProfile.scope); }, [accountProfile.scope]);
  const setProfilePhoneNumber = useCallback(async (value: string) => { await updateAccountProfile({ phoneNumber: value }, undefined, accountProfile.scope); }, [accountProfile.scope]);
  const setProfileEmail = useCallback(async (value: string) => { await updateAccountProfile({ email: value }, undefined, accountProfile.scope); }, [accountProfile.scope]);
  const setProfileGender = useCallback(async (value: string) => { await updateAccountProfile({ gender: value }, undefined, accountProfile.scope); }, [accountProfile.scope]);
  const setProfileDob = useCallback(async (value: string) => { await updateAccountProfile({ dob: value }, undefined, accountProfile.scope); }, [accountProfile.scope]);
  const setProfileAddress = useCallback(async (value: ProfileAddress) => { await updateAccountProfile({ address: value }, undefined, accountProfile.scope); }, [accountProfile.scope]);
  const setProfileTallyTag = useCallback(async (value: string) => { await updateAccountProfile({ tallyTag: value.replace(/^@+/, "").trim() }, undefined, accountProfile.scope); }, [accountProfile.scope]);
  const setProfileImage = useCallback(async (value: string | null, name = "profile.jpg", type = "image/jpeg", width?: number, height?: number) => {
    if (value) await updateAccountProfile({}, { uri: value, name, type, width, height }, accountProfile.scope);
    else await updateAccountProfile({ avatarUrl: null }, undefined, accountProfile.scope);
  }, [accountProfile.scope]);
  const addCustomCategory = useCallback(
    async (categoryName: string) => {
      const trimmed = categoryName?.trim();

      if (!trimmed || !accountProfile.scope) return;

      const storageKey = getCustomCategoriesStorageKey(accountProfile.scope || "signed-out");

      assertAccountDataWritable(accountProfile.scope);
      const next = customCategories.includes(trimmed) ? customCategories : [...customCategories, trimmed];
      await persistAccountData(accountProfile.scope, () => AsyncStorage.setItem(storageKey, JSON.stringify(next)));
      if (accountProfile.scope === getProfileSnapshot().scope) setCustomCategoriesState(next);
    },
    [accountProfile.scope, customCategories],
  );

  const deleteCustomCategory = useCallback(
    async (categoryName: string) => {
      const trimmed = categoryName?.trim();

      if (!trimmed || !accountProfile.scope) return;

      const storageKey = getCustomCategoriesStorageKey(accountProfile.scope || "signed-out");

      assertAccountDataWritable(accountProfile.scope);
      const next = customCategories.filter(item => item !== trimmed);
      await persistAccountData(accountProfile.scope, () => AsyncStorage.setItem(storageKey, JSON.stringify(next)));
      if (accountProfile.scope === getProfileSnapshot().scope) setCustomCategoriesState(next);
    },
    [accountProfile.scope, customCategories],
  );

  // ---------------------------------------------------------
  // NOTIFICATIONS
  // ---------------------------------------------------------

  const addNotification = useCallback((item: Omit<NotificationItem, "id" | "timestamp" | "isUnread"> & Partial<Pick<NotificationItem, "id" | "timestamp" | "isUnread">>) => {
    const notification: NotificationItem = { ...item, id: item.id || 'event-' + Date.now(), timestamp: item.timestamp || new Date().toISOString(), isUnread: item.isUnread ?? true };
    void changeNotifications(items => [notification, ...items.filter(n => n.id !== notification.id)]);
  }, []);
  const markNotificationAsRead = useCallback((id: string) => changeNotifications(items => items.map(n => n.id === id ? { ...n, isUnread: false } : n)), []);
  const markAllNotificationsAsRead = useCallback(() => changeNotifications(items => items.map(n => ({ ...n, isUnread: false }))), []);
  const deleteNotification = useCallback((id: string) => changeNotifications(items => items.filter(n => n.id !== id)), []);
  const clearAllNotifications = useCallback(() => changeNotifications(() => []), []);
  const clearReadNotifications = useCallback(() => changeNotifications(items => items.filter(n => n.isUnread)), []);

  // ---------------------------------------------------------
  // TRANSACTIONS
  // ---------------------------------------------------------

  const addTransaction = useCallback(async (tx: any) => {
    try {
      const record = await saveWalletTransaction(tx);
      await reloadTransactions(true);
      addNotification({ type: 'transaction', title: 'Transaction recorded', description: 'Your manual entry was saved. No wallet money was moved.', referenceId: record.id, route: '/transaction-details?id=' + record.id });
      return true;
    } catch (error) { Alert.alert('Transaction not confirmed', error instanceof Error ? error.message : 'Refresh history before trying again.'); return false; }
  }, [reloadTransactions, addNotification]);
  const deleteTransaction = useCallback(async (id: string) => { await deleteWalletTransaction(id); await reloadTransactions(true); }, [reloadTransactions]);
  const updateTransaction = useCallback(async (id: string, draft: import('./transactions/manual').ManualDraft) => { const result = await editWalletTransaction(id, draft); await reloadTransactions(true); return result; }, [reloadTransactions]);
  const updateBudget = useCallback(async (category: string, limit: number) => runBudgetCommand({ type: 'allocate', allocations: [{ name: category, category, amount: Math.round(limit * 100), startDate: new Date().toISOString().slice(0, 10) }] }, operationId()), []);
  const deleteBudget = useCallback(async (_category: string) => { throw new Error('Deleting budgets is not supported yet.'); }, []);
  const addSavingsGoal = useCallback(async (goal: any) => runPlanCommand({ type: 'create-savings', name: goal.title, kind: 'personal', target: Math.round(goal.target * 100), initial: 0, unlockDate: '', owner: '', tags: [] }, operationId()), []);
  const deleteSavingsGoal = useCallback(async (id: string) => runPlanCommand({ type: 'archive-savings', id }, operationId()), []);
  const updateSavingsGoal = useCallback(async (_id: string, _saved: number, _target: number) => { throw new Error('Use Record contribution on the savings goal.'); }, []);
  const resetData = useCallback(async () => { await resetWallet([]); await reloadTransactions(true); }, [reloadTransactions]);

  return {
    availableBalance: budgetWallet?.openingBalance == null ? null : budgetWallet.openingBalance / 100,
    budgetWallet,
    budgetError: budgetError || budgetWallet?.planningErrors?.budget || null,
    savingsError: budgetError || budgetWallet?.planningErrors?.savings || null,
    ajoError: budgetError || budgetWallet?.planningErrors?.ajo || null,
    reloadBudgetWallet,
    transactions,
    transactionFeedState: transactionFeed.owner === accountProfile.scope ? transactionFeed.state : "idle" as const,
    transactionFeedError: transactionFeed.owner === accountProfile.scope ? transactionFeed.error : null,
    excludedSandboxTransactionCount: transactionFeed.owner === accountProfile.scope ? transactionFeed.excludedSandboxCount : 0,
    refreshTransactions: reloadTransactions,
    trackedBudgetSpending,
    budgets,
    savingsGoals,

    profileImage,
    profileLoading: accountProfile.loading,
    profileSaving: accountProfile.saving,
    profileUploadProgress: accountProfile.uploadProgress,
    profileError: accountProfile.error,
    refreshProfile: () => loadAccountProfile(true),
    setProfileImage,

    loading,
    isAuthenticated,
    token: accountProfile.token || accessToken,
    refreshToken: accountProfile.refreshToken || refreshToken,
    purchaseUserId: accountProfile.scope?.startsWith("id:") ? accountProfile.scope.slice(3) : null,

    themePreference,
    darkModePreference,
    themeMode,
    theme,

    tabBarOpacity,

    setThemePreference,
    setDarkModePreference,
    setTabBarOpacity,

    login,
    logout,

    addTransaction,
    deleteTransaction,
    updateTransaction,

    updateBudget,
    deleteBudget,

    addSavingsGoal,
    deleteSavingsGoal,
    updateSavingsGoal,

    username,
    setUsername,

    profileFullName,
    setProfileFullName,
    profilePhoneNumber,
    setProfilePhoneNumber,
    profileEmail,
    setProfileEmail,
    // Inert compatibility for the inactive appp snapshot. No nickname state or
    // persistence remains, and the active Profile screen has no nickname field.
    profileNickname: "",
    setProfileNickname: async (_value: string) => { throw new Error("Nickname has been removed. No change has been saved."); },
    profileGender,
    setProfileGender,
    profileDob,
    setProfileDob,
    profileAddress,
    profileAddressDetails: accountProfile.profile.addressDetails,
    setProfileAddress,
    profileTallyTag,
    setProfileTallyTag,

    customCategories,
    addCustomCategory,
    deleteCustomCategory,

    savedCards,
    setSavedCards,

    // Onboarding
    onboardingGoals,
    personalization,
    setupReady: !!safeSetupOwner && setupIncomplete,
    setupLoading,
    setupIncomplete,
    onboardingStage: personalization.stage,
    setupError,
    validateOnboardingSession,
    saveSetupStage: async (stage: "birthday" | "goals" | "job" | "pin" | "complete") => {
      if (!safeSetupOwner || !setupIncomplete) throw new Error("Sign in again to continue account setup.");
      await validateOnboardingSession();
      await savePersonalization(safeSetupOwner, { stage });
    },
    saveOnboardingBirthday: async (dateOfBirth: string) => {
      if (!safeSetupOwner || !setupIncomplete) throw new Error("Sign in again to continue account setup.");
      await validateOnboardingSession();
      await savePersonalization(safeSetupOwner, { dateOfBirth, stage: "job" });
    },
    preferencesReady,
    setOnboardingGoals: (goals: string[]) => savePreferences({ goals }),
    employmentStatus,
    setEmploymentStatus: (employment: string | null) => savePreferences({ employment }),
    configureOnboardingPin: async (pin: string) => {
      if (!safeSetupOwner || !setupIncomplete) throw new Error("Sign in again to set your app PIN.");
      await validateOnboardingSession();
      await createPin(safeSetupOwner, pin);
      await savePersonalization(safeSetupOwner, { stage: "complete" });
    },
    completeOnboarding: async () => {
      const owner = safeSetupOwner;
      if (!owner || !setupIncomplete) throw new Error("Sign in again to continue account setup.");
      await validateOnboardingSession();
      if (!await readPin(owner)) throw new Error("Set your six-digit PIN before finishing setup.");
      await savePersonalization(owner, { stage: "complete", completed: true });
      await enrollFirstTimeUser(owner).catch(() => {});
      setGlobalAuth(true);
    },

    // Notifications
    notifications,
    notificationsLoading,
    notificationsError,
    retryNotifications: loadStoredNotifications,
    unreadNotificationCount: notifications.filter((n) => n.isUnread).length,
    addNotification,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
    clearAllNotifications,
    clearReadNotifications,

    resetData,
  };
}
