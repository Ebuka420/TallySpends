import { getProfileSnapshot } from "./profile/repository";
import { assertAccountDataWritable } from "./security/accountDataGuard";

export type AccountContext = {
  owner: string;
  token: string | null;
  refreshToken: string | null;
};

export function getAccountContext(): AccountContext {
  const session = getProfileSnapshot();
  return {
    owner: session.scope || "",
    token: session.token,
    refreshToken: session.refreshToken,
  };
}

export function requireAccountContext(expectedOwner?: string | null, options: { allowDeleting?: boolean } = {}): AccountContext & { owner: string } {
  const context = getAccountContext();
  if (!context.owner || !context.token && !context.refreshToken) {
    throw new Error("Sign in to continue.");
  }
  assertAccountDataWritable(context.owner, options.allowDeleting);
  if (expectedOwner && context.owner !== expectedOwner) {
    throw new Error("Your account changed. Please try again.");
  }
  return context as AccountContext & { owner: string };
}

export function accountContextMatches(owner: string | null, dataOwner: string | null): boolean {
  return Boolean(owner && dataOwner === owner);
}
