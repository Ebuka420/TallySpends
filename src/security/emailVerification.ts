import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ApiRequest } from "../network";
export type EmailStatus = { email: string; emailVerified: boolean };
const cooldownKey = "ts_email_verification_resend_after_v1";
export const verificationPendingKey = (owner: string) => "ts_verify_email_pending_v1_" + encodeURIComponent(owner);
function message(data: unknown, fallback: string) {
  const value = data as { message?: unknown } | null;
  return typeof value?.message === "string" && value.message.trim() ? value.message.slice(0, 400) : fallback;
}
export async function readEmailStatus(request: ApiRequest): Promise<EmailStatus> {
  const result = await request("/api/auth/verify-email/status");
  const data = result.data as Partial<EmailStatus> | null;
  if (result.status !== 200 || typeof data?.email !== "string" || typeof data.emailVerified !== "boolean") throw new Error("Couldn't check email verification. Please try again.");
  return { email: data.email, emailVerified: data.emailVerified };
}
export async function verifyEmailCode(code: string, request: ApiRequest) {
  if (!/^\d{6}$/.test(code)) throw new Error("Enter the six-digit code from your email.");
  const result = await request("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ code }) });
  if (result.status === 400 || result.status === 429) throw new Error(message(result.data, "Couldn't verify this code. Please try again later."));
  if (result.status !== 200 || (result.data as { emailVerified?: unknown } | null)?.emailVerified !== true) throw new Error("Email verification wasn't confirmed. Please try again.");
}
// Shared across screen mounts/accounts; stores timestamps only. Server limits remain authoritative.
export function createVerificationResender(storage: Pick<typeof AsyncStorage, "getItem" | "setItem"> = AsyncStorage, now = Date.now) {
  let busy = false;
  let until = 0;
  const deadline = async () => {
    const saved = Number(await storage.getItem(cooldownKey));
    if (Number.isSafeInteger(saved) && saved > 0) until = Math.max(until, saved);
    return until;
  };
  return { deadline, send: async (request: ApiRequest) => {
    if (busy) throw new Error("A verification email request is already in progress.");
    busy = true;
    try {
      if (await deadline() > now()) throw new Error("Please wait a minute before requesting another code.");
      until = now() + 60000;
      await storage.setItem(cooldownKey, String(until));
      const result = await request("/api/auth/verify-email/send", { method: "POST" });
      if (result.status === 429) {
        until = now() + 60000;
        await storage.setItem(cooldownKey, String(until));
        throw new Error(message(result.data, "Please wait a minute before requesting another code."));
      }
      if (result.status < 200 || result.status >= 300) throw new Error("Couldn't confirm delivery. Check your email before requesting another code.");
    } finally { busy = false; }
  } };
}
export const verificationResender = createVerificationResender();
