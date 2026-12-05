import AsyncStorage from "@react-native-async-storage/async-storage";
import { PermissionsAndroid, Platform } from "react-native";
import { acknowledgeSms, clearSmsOwnerData, configureSmsReader, disableSmsReader, readPendingSms, smsReaderAvailable } from "../../modules/tally-sms-reader";
import type { AuthenticatedBankRequest } from "../banking/backend";
import { formatSmsImportResult, smsImportDisplaySummary, type SmsImportResponse } from "./api";
import { importEligibleBankAlerts } from "./tracking";
import { assertAccountDataWritable, persistAccountData } from "../security/accountDataGuard";
export const SMS_CONSENT_KEY = "ts_sms_import_consent_v1";
export const SMS_SENDERS_KEY = "ts_sms_import_senders_v1";
export const SMS_ENABLED_KEY = "ts_sms_import_enabled_v1";
export const SMS_LAST_RESULT_KEY = "ts_sms_import_last_result_v1";
export const SMS_OWNER_KEY = "ts_sms_import_owner_v2";
export const SMS_LAST_SUCCESS_KEY = "ts_sms_import_last_success_v2";
const SMS_CLEANUP_KEY = "ts_sms_cleanup_required_v2";
let generation = 0;
let job: { owner: string; controller: AbortController; promise: Promise<ReturnType<typeof smsImportDisplaySummary>> } | null = null;
let configuration: Promise<unknown> = Promise.resolve();
const serial = <T,>(action: () => Promise<T>): Promise<T> => {
  const next = configuration.catch(() => {}).then(action); configuration = next; return next;
};
export function cancelSmsSync() { generation++; job?.controller.abort(); }
export async function smsPermissionGranted() {
  return Platform.OS === "android" && smsReaderAvailable() && await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS);
}
export async function getSmsTrackingState(owner: string) {
  await configuration.catch(() => {});
  const values = await AsyncStorage.multiGet([SMS_OWNER_KEY, SMS_CONSENT_KEY, SMS_ENABLED_KEY, SMS_SENDERS_KEY, SMS_LAST_RESULT_KEY, SMS_LAST_SUCCESS_KEY, SMS_CLEANUP_KEY]);
  const value = Object.fromEntries(values);
  const matches = !!owner && value[SMS_OWNER_KEY] === owner;
  return { enabled: matches && value[SMS_CONSENT_KEY] === "true" && value[SMS_ENABLED_KEY] === "true",
    senders: matches ? (value[SMS_SENDERS_KEY] || "").split(/\r?\n/).filter(Boolean) : [],
    result: matches ? value[SMS_LAST_RESULT_KEY] : null, lastSuccess: matches ? value[SMS_LAST_SUCCESS_KEY] : null,
    cleanupRequired: value[SMS_CLEANUP_KEY] === "true", permission: await smsPermissionGranted() };
}
export function disableSmsTracking() {
  cancelSmsSync();
  return serial(async () => {
    // Deny uploads before native cleanup. Failures remain visible and retryable.
    let failure: unknown;
    try { await disableSmsReader(); } catch (error) { failure = error; }
    // Attempt both native and JS cleanup even if either storage layer fails.
    try {
      await AsyncStorage.setItem(SMS_CLEANUP_KEY, "true");
      await AsyncStorage.multiRemove([SMS_OWNER_KEY, SMS_CONSENT_KEY, SMS_ENABLED_KEY, SMS_SENDERS_KEY, SMS_LAST_RESULT_KEY, SMS_LAST_SUCCESS_KEY]);
      if (!failure) await AsyncStorage.removeItem(SMS_CLEANUP_KEY);
    } catch (error) { failure ||= error; }
    if (failure) throw failure;
  });
}
export function clearSmsTrackingForOwner(owner: string) {
  if (job?.owner === owner) { generation++; job.controller.abort(); }
  return serial(async () => {
    let failure: unknown;
    try { await clearSmsOwnerData(owner); } catch (error) { failure = error; }
    let owned = false;
    try { owned = (await AsyncStorage.getItem(SMS_OWNER_KEY)) === owner; }
    catch (error) { failure ||= error; }
    if (owned) {
      try {
        await AsyncStorage.setItem(SMS_CLEANUP_KEY, "true");
        await AsyncStorage.multiRemove([SMS_OWNER_KEY, SMS_CONSENT_KEY, SMS_ENABLED_KEY, SMS_SENDERS_KEY, SMS_LAST_RESULT_KEY, SMS_LAST_SUCCESS_KEY]);
        if (!failure) await AsyncStorage.removeItem(SMS_CLEANUP_KEY);
      } catch (error) { failure ||= error; }
    }
    if (failure) throw failure;
  });
}
export function enableSmsTracking(owner: string, senders: readonly string[]) {
  assertAccountDataWritable(owner);
  cancelSmsSync();
  const started = generation;
  return serial(() => persistAccountData(owner, async () => {
    assertAccountDataWritable(owner);
    const normalized = [...new Set(senders.map(s => s.trim()).filter(Boolean))];
    if (!owner || !normalized.length || normalized.length > 30) throw new Error("Choose between 1 and 30 exact bank senders.");
    if (!await smsPermissionGranted()) throw new Error("Allow incoming SMS access in Android settings first.");
    if (started !== generation) throw new Error("SMS setup was cancelled.");
    await AsyncStorage.setItem(SMS_CLEANUP_KEY, "true");
    await configureSmsReader(false, false, [], "");
    if (started !== generation) throw new Error("SMS setup was cancelled.");
    await configureSmsReader(true, true, normalized, owner);
    if (started !== generation) { await configureSmsReader(false, false, [], ""); throw new Error("SMS setup was cancelled."); }
    await AsyncStorage.multiSet([[SMS_OWNER_KEY, owner], [SMS_CONSENT_KEY, "true"], [SMS_ENABLED_KEY, "true"], [SMS_SENDERS_KEY, normalized.join("\n")]]);
    await AsyncStorage.removeItem(SMS_CLEANUP_KEY);
  }));
}
// One coordinator for foreground and manual sync, with a captured account/session.
export function syncBankAlerts(owner: string, makeRequest: (signal: AbortSignal) => AuthenticatedBankRequest,
  refresh: (signal: AbortSignal) => Promise<unknown>) {
  if (job) return job.promise;
  const controller = new AbortController(), started = generation;
  const check = () => {
    assertAccountDataWritable(owner);
    if (controller.signal.aborted || started !== generation) throw new Error("SMS synchronization stopped. Refresh its status before retrying.");
  };
  const promise = (async () => {
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const state = await getSmsTrackingState(owner); check();
      if (!state.enabled || state.cleanupRequired || !state.permission) throw new Error("Enable SMS tracking and permission for this account first.");
      const request = makeRequest(controller.signal);
      const messages = await readPendingSms(owner); check();
      const responses: SmsImportResponse[] = [];
      for (let offset = 0; offset < messages.length; offset += 25) {
        check();
        if (!await smsPermissionGranted()) throw new Error("Incoming SMS permission was revoked.");
        check();
        const batch = messages.slice(offset, offset + 25);
        const imported = await importEligibleBankAlerts(request, batch, { platform: "android", nativeInboxAvailable: true, consentAccepted: true, allowedSenders: state.senders });
        check();
        if (imported.submitted) {
          if (!imported.response) throw new Error("Import was not confirmed. Alerts remain encrypted for retry.");
          await refresh(controller.signal); check();
          responses.push(imported.response);
        }
        await acknowledgeSms(batch.map(message => message.id), owner); check();
      }
      const summary = smsImportDisplaySummary(responses);
      await serial(async () => { check(); await persistAccountData(owner, () => AsyncStorage.multiSet([[SMS_LAST_RESULT_KEY, formatSmsImportResult(summary)], [SMS_LAST_SUCCESS_KEY, new Date().toISOString()]])); });
      return summary;
    } finally { clearTimeout(timeout); }
  })();
  const current = { owner, controller, promise }; job = current;
  void promise.finally(() => { if (job === current) job = null; }).catch(() => {});
  return promise;
}
