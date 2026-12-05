import { authenticated } from "../authenticated";
import { getProfileSnapshot } from "../profile/repository";
import { requireAccountContext } from "../accountContext";
import { deleteAccount } from "./accountDeletion";
import { cleanupDeletedAccount } from "./accountDataCleanup";
import { runConfirmedAccountDeletion } from "./accountDeletionFlow";

export async function deleteAuthenticatedAccount(password: string): Promise<void> {
  const { owner } = requireAccountContext();
  const profile = getProfileSnapshot().profile;
  await runConfirmedAccountDeletion(
    owner,
    () => authenticated(request => deleteAccount(password, request), owner, { acceptLateResponse: true }),
    () => cleanupDeletedAccount(owner, profile.email, profile.tallyTag),
  );
}
