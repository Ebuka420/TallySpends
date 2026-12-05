import { createApiRequest, type ApiRequest } from "./network";
import { getProfileSnapshot, publishProfileTokens } from "./profile/repository";
import { latestSessionTokens } from "./session";
import { requireAccountContext } from "./accountContext";
import { assertAccountDataWritable } from "./security/accountDataGuard";

/** Repository requests share the same single-flight refresh as screen requests. */
export async function authenticated<T>(
  action: (request: ApiRequest) => Promise<T>,
  expectedOwner = getProfileSnapshot().scope,
  options: { acceptLateResponse?: boolean } = {},
): Promise<T> {
  const session = requireAccountContext(expectedOwner, { allowDeleting: options.acceptLateResponse });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  const check = () => {
    assertAccountDataWritable(session.owner, options.acceptLateResponse);
    if (getProfileSnapshot().scope !== expectedOwner) throw new Error("Your account changed. Please try again.");
  };
  try {
    const request = createApiRequest({ token: session.token, refreshToken: session.refreshToken, saveTokens: async (token, refreshToken) => {
      check();
      const latest = latestSessionTokens({ token, refreshToken });
      publishProfileTokens(latest.token, latest.refreshToken);
    } }, controller.signal);
    const result = await action(async (path, init) => {
      check();
      const response = await request(path, init);
      if (!options.acceptLateResponse) check();
      return response;
    });
    if (!options.acceptLateResponse) check();
    return result;
  } finally { clearTimeout(timeout); }
}
