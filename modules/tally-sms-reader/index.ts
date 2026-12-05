import { requireOptionalNativeModule } from "expo";

export type PendingSms = { id: string; sender: string; body: string; receivedAt: string };
type NativeSmsReader = {
  apiVersion?: number;
  configure: (enabled: boolean, consentAccepted: boolean, allowedSenders: string[], owner: string) => Promise<void>;
  readPending: (owner: string) => Promise<PendingSms[]>;
  acknowledge: (ids: string[], owner: string) => Promise<void>;
  clearPending: () => Promise<void>;
  clearOwner: (owner: string) => Promise<boolean>;
  pendingCount: () => Promise<number>;
  queueStatus: () => Promise<{ pending: number; notQueued: number }>;
};

const native = requireOptionalNativeModule<NativeSmsReader>("TallySmsReader");
export const smsReaderAvailable = () => native?.apiVersion === 2;
export const disableSmsReader = () => {
  if (!native) return Promise.resolve();
  if (native.apiVersion !== 2) return (native.configure as unknown as (a: boolean, b: boolean, c: string[]) => Promise<void>)(false, false, []);
  return native.configure(false, false, [], "");
};
export const configureSmsReader = (enabled: boolean, consentAccepted: boolean, allowedSenders: string[], owner = "") => {
  if (!native || native.apiVersion !== 2) throw new Error("SMS tracking requires the updated Android build.");
  return native.configure(enabled, consentAccepted, allowedSenders, owner);
};
export const readPendingSms = (owner: string) => native?.readPending(owner) ?? Promise.resolve([]);
export const acknowledgeSms = (ids: string[], owner: string) => native?.acknowledge(ids, owner) ?? Promise.resolve();
export const clearPendingSms = () => native?.clearPending() ?? Promise.resolve();
export const clearSmsOwnerData = (owner: string) => {
  if (!native) return Promise.resolve(false);
  if (native.apiVersion !== 2 || typeof native.clearOwner !== "function") {
    return Promise.reject(new Error("Owner-scoped SMS cleanup requires the updated Android build."));
  }
  return native.clearOwner(owner);
};
export const pendingSmsCount = () => native?.pendingCount() ?? Promise.resolve(0);
export const smsQueueStatus = () => native?.queueStatus() ?? Promise.resolve({ pending: 0, notQueued: 0 });
