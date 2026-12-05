import type { ApiRequest } from "../network";

export class AccountDeletionError extends Error {
  constructor(message: string, public readonly retryable = false) {
    super(message);
    this.name = "AccountDeletionError";
  }
}

export async function deleteAccount(password: string, request: ApiRequest): Promise<void> {
  const value = password.trim();
  if (!value) throw new AccountDeletionError("Enter your password to confirm account deletion.");
  if (value.length > 128) throw new AccountDeletionError("Enter a valid password.");

  const response = await request("/api/users/me/delete", {
    method: "POST",
    body: JSON.stringify({ password: value }),
  });

  if (response.status === 429) {
    throw new AccountDeletionError("Too many deletion requests. Wait before trying again.", true);
  }
  if (response.status === 401) {
    throw new AccountDeletionError("Sign in again before confirming account deletion.");
  }
  if (response.status === 400 || response.status === 422) {
    throw new AccountDeletionError("The password or deletion confirmation was rejected. Review the details and try again.");
  }
  if (response.status === 409) {
    throw new AccountDeletionError("Account deletion is blocked by an unresolved account or financial obligation.");
  }
  if (response.status !== 200) {
    throw new AccountDeletionError("Account deletion was not confirmed. Nothing has been confirmed closed.", response.status >= 500);
  }

  const data = response.data as { success?: boolean } | null;
  if (data?.success === false) {
    throw new AccountDeletionError("Account deletion was not confirmed. Nothing has been confirmed closed.");
  }
}

