import { beginAccountDeletion, endAccountDeletion, markAccountDeleted } from "./accountDataGuard";

export class ConfirmedAccountDeletionCleanupError extends Error {
  readonly accountDeleted = true;
  constructor() {
    super("Your account was deleted, but some local account data could not be cleared. Access to the deleted session is disabled on this device.");
    this.name = "ConfirmedAccountDeletionCleanupError";
  }
}

export async function runConfirmedAccountDeletion(
  owner: string,
  confirm: () => Promise<void>,
  cleanup: () => Promise<void>,
) {
  beginAccountDeletion(owner);
  try {
    await confirm();
  } catch (error) {
    endAccountDeletion(owner);
    throw error;
  }
  markAccountDeleted(owner);
  try { await cleanup(); }
  catch { throw new ConfirmedAccountDeletionCleanupError(); }
}
