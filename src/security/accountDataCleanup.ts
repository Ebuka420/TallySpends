import { getProfileSnapshot } from "../profile/repository";
import { stopTutorialForOwner } from "../coach/tutorials";
import { clearPersonalizationOwner, draftOwner } from "../onboarding/personalization";
import { clearLocalPushState } from "../services/pushNotificationService";
import { clearSmsTrackingForOwner } from "../transactions/smsSync";
import { clearReceiptOwnerData } from "../receipts/ocr";
import { expireSession } from "../session";
import { deletePinForOwner } from "./pin";
import { clearPendingSignupForEmail } from "./signup";
import { drainAccountDataWrites, markAccountDeleted } from "./accountDataGuard";
import { clearOwnedAccountStorage } from "./accountDataStorage";
import { persistAccountDeletionTombstone } from "./accountDeletionTombstone";

export async function cleanupDeletedAccount(owner: string, email = "", tallyTag = "") {
  const normalizedEmail = email.trim().toLowerCase();
  const aliases = [...new Set([owner, normalizedEmail ? `email:${normalizedEmail}` : "", normalizedEmail ? draftOwner(normalizedEmail) : ""].filter(Boolean))];
  aliases.forEach(alias => markAccountDeleted(alias));
  const tombstones = await Promise.allSettled(aliases.map(persistAccountDeletionTombstone));
  aliases.forEach(alias => {
    clearPersonalizationOwner(alias);
    stopTutorialForOwner(alias);
    clearReceiptOwnerData(alias);
  });

  const activeOwner = getProfileSnapshot().scope === owner;
  const sessionTasks: Promise<unknown>[] = [clearSmsTrackingForOwner(owner)];
  if (activeOwner) {
    sessionTasks.push(expireSession(), clearLocalPushState());
  }
  await Promise.allSettled(aliases.map(drainAccountDataWrites));
  const tasks: Promise<unknown>[] = [
    ...sessionTasks,
    clearOwnedAccountStorage(owner, normalizedEmail, tallyTag),
    deletePinForOwner(owner),
    ...aliases.filter(alias => alias !== owner).map(deletePinForOwner),
  ];
  if (normalizedEmail) tasks.push(clearPendingSignupForEmail(normalizedEmail));

  const results = await Promise.allSettled(tasks);
  if (tombstones.some(result => result.status === "rejected") || results.some(result => result.status === "rejected")) {
    throw new Error("Your account was deleted, but some local account data could not be cleared. Access to the deleted session is disabled on this device.");
  }
}
