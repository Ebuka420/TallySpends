import { API_URL } from "./api";

export type AuthenticatedSession = {
  accessToken: string;
  refreshToken?: string;
  userId?: number | string;
  fullName?: string;
  email?: string;
  tallyTag?: string;
  phoneNumber?: string;
};

const signupFieldLabels: Record<string, string> = {
  fullname: "full name",
  email: "email",
  password: "password",
  tallytag: "TallyTag",
  phonenumber: "phone number",
};

function validationMessage(data: unknown): string | undefined {
  if (!data || typeof data !== "object" || !("errors" in data) || !data.errors || typeof data.errors !== "object") return undefined;
  const issues = Object.entries(data.errors as Record<string, unknown>)
    .flatMap(([field, messages]) => {
      const label = signupFieldLabels[field.replace(/[^a-z]/gi, "").toLowerCase()];
      if (!label) return [];
      const details = (Array.isArray(messages) ? messages : [messages])
        .filter((message): message is string => typeof message === "string")
        .map(message => message.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .slice(0, 2);
      return details.length ? details.map(detail => `${label}: ${detail}`) : [label];
    });
  return issues.length ? `Please correct: ${issues.join("; ")}.` : undefined;
}

function readSession(data: unknown): AuthenticatedSession | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const value = data as Record<string, unknown>;
  const accessToken = value.accessToken || value.token;
  if (typeof accessToken !== "string" || !accessToken.trim()) return null;
  return {
    accessToken,
    ...(typeof value.refreshToken === "string" ? { refreshToken: value.refreshToken } : {}),
    ...(typeof value.userId === "number" || typeof value.userId === "string" ? { userId: value.userId } : {}),
    ...(typeof value.fullName === "string" ? { fullName: value.fullName } : {}),
    ...(typeof value.email === "string" ? { email: value.email } : {}),
    ...(typeof value.tallyTag === "string" ? { tallyTag: value.tallyTag } : {}),
    ...(typeof value.phoneNumber === "string" ? { phoneNumber: value.phoneNumber } : {}),
  };
}

async function postAuth(path: "/api/auth/login" | "/api/auth/register", body: object, send: typeof fetch): Promise<unknown> {
  if (!API_URL.startsWith("https://")) throw new Error("Secure authentication is unavailable.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await send(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      if (path === "/api/auth/register" && response.status === 409) {
        throw new Error("An account with this email or TallyTag already exists. Log in instead.");
      }
      const message = validationMessage(data) ||
        (data && typeof data === "object" && "message" in data && typeof data.message === "string" ? data.message : "") ||
        (data && typeof data === "object" && "title" in data && typeof data.title === "string" ? data.title : "");
      if (response.status === 429) throw new Error("Too many attempts. Please wait before trying again.");
      if (path === "/api/auth/login" && [400, 401].includes(response.status)) {
        throw new Error(message || "Email or TallyTag or password is incorrect.");
      }
      throw new Error(message || (path === "/api/auth/register" ? "Unable to create your account. Please try again." : "Authentication failed. Please try again."));
    }
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error(path === "/api/auth/register" ? "Account creation timed out. Check your connection and try again." : "Sign-in timed out. Check your connection and try again.");
    if (error instanceof TypeError) throw new Error(path === "/api/auth/register" ? "Couldn't connect to account setup. Check your connection and try again." : "Couldn't connect to sign in. Check your connection and try again.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function loginSession(identifier: string, password: string, send: typeof fetch = fetch): Promise<AuthenticatedSession> {
  const data = await postAuth("/api/auth/login", { emailOrTallyTag: identifier, password }, send);
  const session = readSession(data);
  if (!session) throw new Error("The server did not return an access token. Please try signing in again.");
  return session;
}

export async function registerSession(
  signup: { fullName: string; email: string; password: string; tallyTag: string; phoneNumber: string },
  send: typeof fetch = fetch,
): Promise<AuthenticatedSession> {
  const registered = await postAuth("/api/auth/register", signup, send);
  const immediateSession = readSession(registered);
  if (immediateSession) return immediateSession;
  return loginSession(signup.email, signup.password, send);
}
