import type { ApiRequest, ApiResponse } from "../network";
import type { WalletAccount } from "./api";
import { decodeAccount } from "./api";
import {
  kycMachineCodeFromResponse,
  logKycDiagnostic,
  type KycDiagnosticEndpoint,
} from "./kycDiagnostics";

export type KycNextStep =
  | "verify_email"
  | "verify_identity"
  | "under_review"
  | "submit_details"
  | "opening_account"
  | "done";

export type KycErrorCode =
  | "identity_not_verified"
  | "email_not_verified"
  | "underage"
  | "bvn_mismatch"
  | "phone_required"
  | "details_rejected"
  | "already_verified"
  | "under_review"
  | "verification_unavailable"
  | "duplicate_bvn"
  | "duplicate_phone_number"
  | "too_many_requests"
  | "status_check_timeout"
  | "conflict"
  | "unknown_error";

export type KycStatusResponse = {
  nextStep: KycNextStep;
  status: string;
  verifiedFirstName?: string | null;
  verifiedLastName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  needsPhone?: boolean;
  message?: string | null;
  identityConflictResolved?: boolean;
};

export type KycSessionResponse = {
  widgetId: string;
  referenceId: string;
  email: string;
  appId?: string;
  publicKey?: string;
};

export type SubmitKycRequest = {
  bvn: string;
  addressLine1: string;
  city: string;
  state: string;
  phoneNumber?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  dateOfBirth?: string;
  gender?: string;
};

export class KycServiceError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: KycErrorCode
  ) {
    super(message);
    this.name = "KycServiceError";
  }
}

export function validateBvn(bvn: string): boolean {
  if (!bvn || typeof bvn !== "string") return false;
  return /^\d{11}$/.test(bvn.trim());
}

export function validateKycSubmission(data: SubmitKycRequest): void {
  if (!data || typeof data !== "object") {
    throw new Error("KYC submission details are required.");
  }
  if (!validateBvn(data.bvn)) {
    throw new Error("BVN must be exactly 11 digits.");
  }
  if (!data.addressLine1 || !data.addressLine1.trim()) {
    throw new Error("Address line 1 is required.");
  }
  if (!data.city || !data.city.trim()) {
    throw new Error("City is required.");
  }
  if (!data.state || !data.state.trim()) {
    throw new Error("State is required.");
  }
  if (data.phoneNumber && !/^\+?[0-9]{10,14}$/.test(data.phoneNumber.replace(/[\s-]/g, ""))) {
    throw new Error("Enter a valid phone number.");
  }
}

export type KycField = "bvn" | "addressLine1" | "city" | "state" | "phoneNumber";
export function kycFieldErrors(data: SubmitKycRequest, needsPhone = false): Partial<Record<KycField, string>> {
  const errors: Partial<Record<KycField, string>> = {};
  if (!validateBvn(data.bvn)) errors.bvn = "BVN must be exactly 11 digits.";
  if (!data.addressLine1.trim()) errors.addressLine1 = "Enter your residential address.";
  if (!data.city.trim()) errors.city = "Enter your city.";
  if (!data.state.trim()) errors.state = "Choose your state.";
  if (needsPhone && !data.phoneNumber?.trim()) errors.phoneNumber = "Enter your phone number to continue.";
  else if (data.phoneNumber && !/^\+?[0-9]{10,14}$/.test(data.phoneNumber.replace(/[\s-]/g, ""))) errors.phoneNumber = "Enter a valid phone number.";
  return errors;
}

function duplicateIdentityCode(message: unknown): KycErrorCode | null {
  if (typeof message !== "string") return null;
  const raw = message.toLowerCase();
  if (/\bphone number\b.{0,80}\balready linked to another tallyspends wallet\b/.test(raw)) return "duplicate_phone_number";
  if (/\bbvn\b.{0,80}\balready linked to another tallyspends wallet\b/.test(raw)) return "duplicate_bvn";
  return null;
}

export function extractKycErrorCode(data: unknown, status: number): KycErrorCode {
  let hasExplicitMachineCode = false;
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    const primary = String(obj.code || obj.error || "").toLowerCase().replace(/[\s-]/g, "_");
    hasExplicitMachineCode =
      (typeof obj.code === "string" && !!obj.code.trim()) ||
      (typeof obj.error === "string" && /^[a-z0-9_-]+$/i.test(obj.error.trim()));
    if (primary.includes("duplicate_phone_number") || primary.includes("phone_number_already_linked")) return "duplicate_phone_number";
    if (primary.includes("duplicate_bvn") || primary.includes("bvn_already_linked")) return "duplicate_bvn";
    if (primary.includes("details_rejected")) {
      const duplicateCode = duplicateIdentityCode(obj.message);
      if (duplicateCode) return duplicateCode;
    }
  }
  const values = data && typeof data === "object"
    ? [
        (data as Record<string, unknown>).code,
        (data as Record<string, unknown>).error,
        (data as Record<string, unknown>).status,
        (data as Record<string, unknown>).detail,
        (data as Record<string, unknown>).title,
        (data as Record<string, unknown>).message,
      ]
    : [data];

  for (const value of values) {
    if (typeof value !== "string") continue;
    const raw = value.toLowerCase().replace(/[\s-]/g, "_");
    const isMessage = !!data && typeof data === "object" && value === (data as Record<string, unknown>).message;
    if ((!isMessage && (raw.includes("duplicate_phone_number") || raw.includes("phone_number_already_linked"))) || raw === "duplicate_phone_number" || raw === "phone_number_already_linked") return "duplicate_phone_number";
    if ((!isMessage && (raw.includes("duplicate_bvn") || raw.includes("bvn_already_linked"))) || raw === "duplicate_bvn" || raw === "bvn_already_linked") return "duplicate_bvn";
    if (raw.includes("identity_not_verified") || raw === "identitynotverified") return "identity_not_verified";
    if (raw.includes("email_not_verified") || raw === "emailnotverified") return "email_not_verified";
    if (raw.includes("underage")) return "underage";
    if (raw.includes("bvn_mismatch") || raw === "bvnmismatch") return "bvn_mismatch";
    if (raw.includes("phone_required") || raw === "phonerequired") return "phone_required";
    if (raw.includes("details_rejected") || raw === "detailsrejected") return "details_rejected";
    if (raw.includes("already_verified") || raw === "alreadyverified") return "already_verified";
    if (raw.includes("under_review") || raw === "underreview") return "under_review";
    if (raw.includes("verification_unavailable") || raw === "verificationunavailable") return "verification_unavailable";
    if (raw.includes("too_many_requests")) return "too_many_requests";
    if (raw.includes("conflict")) return "conflict";
  }

  if (data && typeof data === "object" && !hasExplicitMachineCode) {
    const duplicateCode = duplicateIdentityCode((data as Record<string, unknown>).message);
    if (duplicateCode) return duplicateCode;
  }
  if (!hasExplicitMachineCode) {
    const duplicateCode = duplicateIdentityCode(data);
    if (duplicateCode) return duplicateCode;
  }
  if (status === 409) return "conflict";
  if (status === 429) return "too_many_requests";
  return "unknown_error";
}

export function kycErrorMessage(code: KycErrorCode, fallbackMessage?: string): string {
  if (fallbackMessage && fallbackMessage.trim()) return fallbackMessage.trim();
  switch (code) {
    case "identity_not_verified":
      return "Identity verification is required before proceeding.";
    case "email_not_verified":
      return "Please verify your email address before setting up your wallet.";
    case "underage":
      return "You must be at least 18 years old to open a wallet account.";
    case "bvn_mismatch":
      return "The BVN provided does not match your verified identity details.";
    case "phone_required":
      return "A valid phone number is required to complete verification.";
    case "details_rejected":
      return "The provided details could not be verified. Please check and try again.";
    case "already_verified":
      return "Your identity has already been verified.";
    case "under_review":
      return "Your verification details are currently under review. Please check back shortly.";
    case "verification_unavailable":
      return "Verification service is temporarily unavailable. Please try again later.";
    case "duplicate_bvn":
      return "This BVN is already linked to another TallySpends wallet. Contact support for account recovery.";
    case "duplicate_phone_number":
      return "The phone number on this BVN is already linked to another TallySpends wallet. Contact support for account recovery.";
    case "conflict":
      return "A verification or account opening request is already in progress.";
    case "too_many_requests":
      return "Too many attempts. Please wait a minute before trying again.";
    case "status_check_timeout":
      return "We couldn't confirm your verification status yet. Check again shortly.";
    default:
      return "Unable to complete KYC verification at this time. Please retry.";
  }
}

export function kycError(status: number, data?: unknown): KycServiceError {
  const code = extractKycErrorCode(data, status);
  const serverMsg = data && typeof data === "object" && typeof (data as Record<string, unknown>).message === "string"
    ? (data as Record<string, string>).message
    : typeof data === "string" ? data : undefined;
  const isDuplicateIdentity = code === "duplicate_bvn" || code === "duplicate_phone_number";
  const message = isDuplicateIdentity && serverMsg
    ? serverMsg
    : kycErrorMessage(code);
  return new KycServiceError(message, status, code);
}

export function isKycIdentityConflict(code: KycErrorCode | null): boolean {
  return code === "duplicate_bvn" || code === "duplicate_phone_number";
}

async function requestKyc(
  endpoint: KycDiagnosticEndpoint,
  request: ApiRequest,
  init?: RequestInit,
): Promise<ApiResponse> {
  logKycDiagnostic("request_started", { endpoint });
  try {
    const response = await request(endpoint, init);
    logKycDiagnostic("response_received", {
      endpoint,
      httpStatus: response.status,
      machineCode: kycMachineCodeFromResponse(response.data),
    });
    return response;
  } catch (error) {
    logKycDiagnostic("request_failed", { endpoint, errorCode: "transport_error" });
    throw error;
  }
}

function throwKycResponseError(endpoint: KycDiagnosticEndpoint, response: ApiResponse): never {
  const error = kycError(response.status, response.data);
  logKycDiagnostic("backend_error", {
    endpoint,
    httpStatus: response.status,
    errorCode: error.code,
    machineCode: kycMachineCodeFromResponse(response.data),
  });
  throw error;
}

const VALID_NEXT_STEPS: Set<string> = new Set([
  "verify_email",
  "verify_identity",
  "under_review",
  "submit_details",
  "opening_account",
  "done",
]);

export function decodeKycStatus(data: unknown): KycStatusResponse {
  if (!data || typeof data !== "object") {
    throw new Error("Invalid KYC status response.");
  }
  const item = data as Record<string, unknown>;
  const nextStepRaw = String(item.nextStep || item.next_step || "").trim().toLowerCase();
  if (!VALID_NEXT_STEPS.has(nextStepRaw)) {
    throw new Error(`Unrecognized KYC next step: ${nextStepRaw}`);
  }
  return {
    nextStep: nextStepRaw as KycNextStep,
    status: String(item.status || nextStepRaw),
    verifiedFirstName: typeof item.verifiedFirstName === "string" ? item.verifiedFirstName : typeof item.verified_first_name === "string" ? item.verified_first_name : null,
    verifiedLastName: typeof item.verifiedLastName === "string" ? item.verifiedLastName : typeof item.verified_last_name === "string" ? item.verified_last_name : null,
    email: typeof item.email === "string" ? item.email : null,
    phoneNumber: typeof item.phoneNumber === "string" ? item.phoneNumber : typeof item.phone_number === "string" ? item.phone_number : null,
    needsPhone: typeof item.needsPhone === "boolean" ? item.needsPhone : typeof item.needs_phone === "boolean" ? item.needs_phone : undefined,
    message: typeof item.message === "string" ? item.message : null,
    identityConflictResolved: item.identityConflictResolved === true || item.identity_conflict_resolved === true,
  };
}

export function decodeKycSession(data: unknown): KycSessionResponse {
  if (!data || typeof data !== "object") {
    throw new Error("Invalid KYC session response.");
  }
  const item = data as Record<string, unknown>;
  const widgetId = String(item.widgetId || item.widget_id || "").trim();
  const referenceId = String(item.referenceId || item.reference_id || "").trim();
  const email = String(item.email || "").trim();

  if (!widgetId || !referenceId) {
    throw new Error("KYC session response missing widgetId or referenceId.");
  }

  return {
    widgetId,
    referenceId,
    email,
    appId: typeof item.appId === "string" ? item.appId : undefined,
    publicKey: typeof item.publicKey === "string" ? item.publicKey : undefined,
  };
}

export const kycApi = {
  async getStatus(request: ApiRequest): Promise<KycStatusResponse> {
    const endpoint = "/api/wallet/kyc";
    const res = await requestKyc(endpoint, request);
    if (res.status !== 200) throwKycResponseError(endpoint, res);
    try {
      const status = decodeKycStatus(res.data);
      logKycDiagnostic("status_decoded", { endpoint, httpStatus: res.status, nextStep: status.nextStep });
      return status;
    } catch (error) {
      logKycDiagnostic("response_invalid", { endpoint, httpStatus: res.status, errorCode: "invalid_kyc_status" });
      throw error;
    }
  },

  async createSession(request: ApiRequest): Promise<KycSessionResponse> {
    const endpoint = "/api/wallet/kyc/session";
    const res = await requestKyc(endpoint, request, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    if (res.status !== 200) throwKycResponseError(endpoint, res);
    try {
      const session = decodeKycSession(res.data);
      logKycDiagnostic("session_decoded", { endpoint, httpStatus: res.status });
      return session;
    } catch (error) {
      logKycDiagnostic("response_invalid", { endpoint, httpStatus: res.status, errorCode: "invalid_kyc_session" });
      throw error;
    }
  },

  async submitDetails(
    data: SubmitKycRequest,
    request: ApiRequest
  ): Promise<{ nextStep: KycNextStep; status: string; message?: string }> {
    validateKycSubmission(data);
    // Sanitize payload: never mutate or leak
    const payload = {
      bvn: data.bvn.trim(),
      addressLine1: data.addressLine1.trim(),
      city: data.city.trim(),
      state: data.state.trim(),
      ...(data.phoneNumber ? { phoneNumber: data.phoneNumber.trim() } : {}),
      ...(data.firstName ? { firstName: data.firstName.trim() } : {}),
      ...(data.middleName ? { middleName: data.middleName.trim() } : {}),
      ...(data.lastName ? { lastName: data.lastName.trim() } : {}),
      ...(data.dateOfBirth ? { dateOfBirth: data.dateOfBirth.trim() } : {}),
      ...(data.gender ? { gender: data.gender.trim() } : {}),
    };

    const endpoint = "/api/wallet/kyc";
    const res = await requestKyc(endpoint, request, {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "Content-Type": "application/json" },
    });

    if (res.status === 202) {
      logKycDiagnostic("status_decoded", { endpoint, httpStatus: res.status, nextStep: "opening_account" });
      return {
        nextStep: "opening_account",
        status: "opening_account",
        message: "Account creation in progress.",
      };
    }

    if (res.status !== 200) {
      throwKycResponseError(endpoint, res);
    }

    let decoded: KycStatusResponse;
    try {
      decoded = decodeKycStatus(res.data);
    } catch (error) {
      logKycDiagnostic("response_invalid", { endpoint, httpStatus: res.status, errorCode: "invalid_kyc_status" });
      throw error;
    }
    logKycDiagnostic("status_decoded", { endpoint, httpStatus: res.status, nextStep: decoded.nextStep });
    return {
      nextStep: decoded.nextStep,
      status: decoded.status,
      message: decoded.message || undefined,
    };
  },

  async getAccount(request: ApiRequest): Promise<WalletAccount | null> {
    const endpoint = "/api/wallet/account";
    const res = await requestKyc(endpoint, request);
    if (res.status === 404) return null;
    if (res.status === 202) return null; // Still in progress
    if (res.status !== 200) throwKycResponseError(endpoint, res);
    try {
      const account = decodeAccount(res.data);
      logKycDiagnostic("account_decoded", { endpoint, httpStatus: res.status });
      return account;
    } catch (error) {
      logKycDiagnostic("response_invalid", { endpoint, httpStatus: res.status, errorCode: "invalid_wallet_account" });
      throw error;
    }
  },
};
