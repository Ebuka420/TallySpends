import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "../api";

export const RESET_CODE_COOLDOWN_MS = 60_000;
export const RESET_REQUEST_NOTICE = "If an account uses this email, you'll receive a reset code shortly. Check your inbox and spam folder.";
const cooldownKey = "ts_password_recovery_cooldowns_v1";
export type RecoveryCooldowns = { requestCode: number; resetPassword: number };

export class PasswordRecoveryError extends Error {
  constructor(message: string, public readonly retryAt = 0) {
    super(message);
    this.name = "PasswordRecoveryError";
  }
}

export function normalizeRecoveryEmail(email: string) {
  const value = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new PasswordRecoveryError("Enter the email address for your TallySpends account.");
  return value;
}

export function recoveryWaitSeconds(deadline: number, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

function requireSecureApi() {
  if (!API_URL?.startsWith("https://")) throw new PasswordRecoveryError("Secure password recovery is unavailable. Please try again later.");
}

function checkCancelled(signal: AbortSignal) {
  if (signal.aborted) throw new PasswordRecoveryError("Password recovery was cancelled.");
}

function retryDeadline(response: Response, now: number) {
  const value = response.headers?.get("Retry-After")?.trim();
  const retryAt = value && /^\d+$/.test(value) ? now + Number(value) * 1000 : value ? Date.parse(value) : NaN;
  return Number.isSafeInteger(retryAt) ? Math.max(now + RESET_CODE_COOLDOWN_MS, retryAt) : now + RESET_CODE_COOLDOWN_MS;
}

async function explicitlyRejected(response: Response) {
  // Never display or log the response body: it may contain sensitive details.
  const data = await response.json().catch(() => null);
  return data?.success === false || ["failed", "error", "pending", "processing"].includes(String(data?.status || "").toLowerCase());
}

export function createPasswordRecoveryClient(
  storage: Pick<typeof AsyncStorage, "getItem" | "setItem"> = AsyncStorage,
  now: () => number = Date.now,
) {
  let cooldowns: RecoveryCooldowns = { requestCode: 0, resetPassword: 0 };
  let hydration: Promise<void> | null = null;
  let writes: Promise<void> = Promise.resolve();
  let requestingCode = false;
  let resetting = false;

  async function getCooldowns(): Promise<RecoveryCooldowns> {
    if (!hydration) {
      hydration = storage.getItem(cooldownKey).then(raw => {
        let saved: Partial<RecoveryCooldowns> = {};
        try { saved = raw ? JSON.parse(raw) || {} : {}; } catch { /* Invalid timestamps cannot authorize or verify an account. */ }
        for (const key of ["requestCode", "resetPassword"] as const) {
          const value = saved[key];
          if (Number.isSafeInteger(value) && Number(value) > 0) cooldowns[key] = Math.max(cooldowns[key], Number(value));
        }
      }).catch(() => {
        hydration = null;
        throw new PasswordRecoveryError("Couldn't prepare password recovery on this device. Please try again.");
      });
    }
    await hydration;
    return { ...cooldowns };
  }

  async function extendCooldown(key: keyof RecoveryCooldowns, deadline: number) {
    cooldowns[key] = Math.max(cooldowns[key], deadline);
    // Persist timestamps only, never email addresses, codes or passwords.
    const write = writes.catch(() => {}).then(() => storage.setItem(cooldownKey, JSON.stringify(cooldowns)));
    writes = write;
    try { await write; }
    catch { throw new PasswordRecoveryError("Couldn't save the retry timer. Please wait before trying again.", cooldowns[key]); }
  }

  function checkCooldown(key: keyof RecoveryCooldowns) {
    const seconds = recoveryWaitSeconds(cooldowns[key], now());
    if (seconds) throw new PasswordRecoveryError(`Please wait ${seconds} seconds before trying again.`, cooldowns[key]);
  }

  async function post(path: string, body: object, signal: AbortSignal, send: typeof fetch) {
    checkCancelled(signal);
    try {
      return await send(`${API_URL}${path}`, {
        method: "POST", signal, redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      throw new PasswordRecoveryError(path.endsWith("/forgot-password")
        ? "The code request couldn't be confirmed. Check your email before requesting another code."
        : "The password reset couldn't be confirmed. Try signing in with your new password before retrying.");
    }
  }

  async function requestPasswordReset(email: string, signal: AbortSignal, send: typeof fetch = fetch) {
    requireSecureApi();
    const normalizedEmail = normalizeRecoveryEmail(email);
    checkCancelled(signal);
    if (requestingCode) throw new PasswordRecoveryError("A reset code request is already in progress.");
    requestingCode = true;
    try {
      await getCooldowns();
      checkCooldown("requestCode");
      checkCancelled(signal);
      // Reserve before sending: timeout/cancellation does not prove the backend
      // did not queue an email. Never automatically retry this request.
      await extendCooldown("requestCode", now() + RESET_CODE_COOLDOWN_MS);
      const response = await post("/api/auth/forgot-password", { email: normalizedEmail }, signal, send);
      if (response.status === 429) {
        await extendCooldown("requestCode", retryDeadline(response, now()));
        throw new PasswordRecoveryError("Too many requests. Please wait before requesting another code.", cooldowns.requestCode);
      }
      checkCancelled(signal);
      if (![200, 202, 204].includes(response.status) || response.status === 200 && await explicitlyRejected(response)) {
        throw new PasswordRecoveryError("We couldn't request a reset code right now. Please try again later.");
      }
      checkCancelled(signal);
      return RESET_REQUEST_NOTICE;
    } finally { requestingCode = false; }
  }

  async function resetPassword(email: string, code: string, newPassword: string, signal: AbortSignal, send: typeof fetch = fetch) {
    requireSecureApi();
    const normalizedEmail = normalizeRecoveryEmail(email);
    if (!/^\d{6}$/.test(code)) throw new PasswordRecoveryError("Enter the six-digit reset code.");
    if (newPassword.length < 6) throw new PasswordRecoveryError("Your new password must be at least 6 characters.");
    checkCancelled(signal);
    if (resetting) throw new PasswordRecoveryError("A password reset is already in progress.");
    resetting = true;
    try {
      await getCooldowns();
      checkCooldown("resetPassword");
      const response = await post("/api/auth/reset-password", { email: normalizedEmail, code, newPassword }, signal, send);
      if (response.status === 429) {
        await extendCooldown("resetPassword", retryDeadline(response, now()));
        throw new PasswordRecoveryError("Too many attempts. Please wait before trying again.", cooldowns.resetPassword);
      }
      checkCancelled(signal);
      if (response.status === 400 || response.status === 410) throw new PasswordRecoveryError("That code is incorrect or expired, or the new password was rejected. Check the details or request a new code.");
      if (![200, 204].includes(response.status) || response.status === 200 && await explicitlyRejected(response)) {
        throw new PasswordRecoveryError("The password reset wasn't confirmed. Try signing in with your new password before retrying.");
      }
      checkCancelled(signal);
    } finally { resetting = false; }
  }

  return { requestPasswordReset, resetPassword, getCooldowns };
}

const recovery = createPasswordRecoveryClient();
export const requestPasswordReset = recovery.requestPasswordReset;
export const resetPassword = recovery.resetPassword;
export const getPasswordRecoveryCooldowns = recovery.getCooldowns;
