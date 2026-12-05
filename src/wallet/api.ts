import type { ApiRequest, ApiResponse } from "../network";
export type WalletBalance = { balanceKobo: number; currency: "NGN" };
export type WalletAccount = {
  accountNumber: string;
  accountName: string;
  bankName: string;
  bankCode?: string;
  status: string;
};
export type VirtualAccount = WalletAccount;
export type WalletEntry = { id: string; amount: number; entryType: "Credit" | "Debit"; status: "Pending" | "Posted" | "Reversed"; source: string; description: string; createdAt: string };
export type PaymentReceipt = { reference: string; status: "Completed" | "Pending" | "Failed" | "InsufficientFunds" | "RecipientNotVerified"; recipientName: string | null; amountKobo?: number };
export type PaymentDraft = { kind: "user"; paymentId: string; amountKobo: number; note: string }
  | { kind: "bank"; bankCode: string; accountNumber: string; amountKobo: number; narration: string };
export function amountKobo(text: string): number {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) throw new Error("Enter an amount with no more than two decimal places.");
  const [whole, fraction = ""] = text.split(".");
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(value) || value <= 0 || value > 100000000) throw new Error("Enter between ₦0.01 and ₦1,000,000.");
  return value;
}
export type WalletErrorCode =
  | "insufficient_funds"
  | "invalid_amount"
  | "invalid_bank_code"
  | "invalid_account_number"
  | "wallet_not_ready"
  | "recipient_not_verified"
  | "failed"
  | "unavailable"
  | "too_many_requests"
  | "conflict"
  | "unknown_error";

export class WalletServiceError extends Error {
  constructor(message: string, public status: number, public code?: WalletErrorCode) {
    super(message);
    this.name = "WalletServiceError";
  }
}

export function extractErrorCode(data: unknown, status: number): WalletErrorCode {
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    const raw = String(obj.code || obj.error || obj.status || obj.detail || obj.title || "").toLowerCase().replace(/[\s-]/g, "_");
    if (raw.includes("insufficient_funds") || raw === "insufficientfunds") return "insufficient_funds";
    if (raw.includes("invalid_amount") || raw === "invalidamount") return "invalid_amount";
    if (raw.includes("invalid_bank_code") || raw === "invalidbankcode") return "invalid_bank_code";
    if (raw.includes("invalid_account_number") || raw === "invalidaccountnumber") return "invalid_account_number";
    if (raw.includes("wallet_not_ready") || raw === "walletnotready") return "wallet_not_ready";
    if (raw.includes("recipient_not_verified") || raw === "recipientnotverified") return "recipient_not_verified";
    if (raw.includes("failed")) return "failed";
    if (raw.includes("unavailable")) return "unavailable";
  }
  if (typeof data === "string") {
    const raw = data.toLowerCase().replace(/[\s-]/g, "_");
    if (raw.includes("insufficient_funds")) return "insufficient_funds";
    if (raw.includes("invalid_amount")) return "invalid_amount";
    if (raw.includes("invalid_bank_code")) return "invalid_bank_code";
    if (raw.includes("invalid_account_number")) return "invalid_account_number";
    if (raw.includes("wallet_not_ready")) return "wallet_not_ready";
    if (raw.includes("recipient_not_verified")) return "recipient_not_verified";
  }
  if (status === 403) return "wallet_not_ready";
  if (status === 422) return "recipient_not_verified";
  if (status === 429) return "too_many_requests";
  if (status === 409) return "conflict";
  if (status === 502) return "failed";
  if (status === 503) return "unavailable";
  return "unknown_error";
}

export function walletError(status: number, data?: unknown): WalletServiceError {
  const code = extractErrorCode(data, status);
  const serverMsg = data && typeof data === "object" && typeof (data as any).message === "string" ? (data as any).message : undefined;

  let message: string;
  if (serverMsg && typeof serverMsg === "string" && serverMsg.trim()) {
    message = serverMsg.trim();
  } else if (code === "insufficient_funds") {
    message = "Insufficient balance in your wallet to complete this transfer.";
  } else if (code === "invalid_amount") {
    message = "The transfer amount is invalid. Please check and try again.";
  } else if (code === "invalid_bank_code") {
    message = "The selected bank code is invalid.";
  } else if (code === "invalid_account_number") {
    message = "The recipient account number is invalid.";
  } else if (code === "wallet_not_ready") {
    message = "Your wallet is not ready for transactions. Please complete verification.";
  } else if (code === "recipient_not_verified") {
    message = "The recipient could not be verified. Please verify the account details.";
  } else if (code === "failed") {
    message = "Transfer failed. Any deducted funds have been returned according to our policy.";
  } else if (code === "unavailable") {
    message = "The wallet service is temporarily unavailable. Please try again later.";
  } else if (status === 403) {
    message = "Your account is not eligible for this operation. Contact support.";
  } else if (status === 404) {
    message = "The account or payment could not be found.";
  } else if (status === 409) {
    message = "This payment key was used for different details. Check the previous payment before starting a new one.";
  } else if (status === 429) {
    message = "Too many requests. Money movement is limited to 10 requests per minute. Wait a moment and try again.";
  } else if (status === 400) {
    message = "The service rejected these details. Check the recipient and amount.";
  } else {
    message = "The wallet service couldn't complete this request. Please retry.";
  }
  return new WalletServiceError(message, status, code);
}
function object(value: unknown): Record<string, any> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("The wallet service returned an unreadable response.");
  return value as Record<string, any>;
}
export function decodeBalance(value: unknown): WalletBalance {
  const item = object(value);
  if (!Number.isSafeInteger(item.balanceKobo) || item.currency !== "NGN" || typeof item.balance !== "number"
    || !Number.isFinite(item.balance) || Math.round(item.balance * 100) !== item.balanceKobo) throw new Error("The wallet balance could not be verified.");
  return { balanceKobo: item.balanceKobo, currency: "NGN" };
}
export function decodeAccount(value: unknown): WalletAccount {
  const item = object(value);
  const accountNumber = String(item.accountNumber || item.account_number || "").trim();
  const accountName = String(item.accountName || item.account_name || "").trim();
  const bankName = String(item.bankName || item.bank_name || "").trim();
  const bankCode = typeof item.bankCode === "string" ? item.bankCode.trim() : typeof item.bank_code === "string" ? item.bank_code.trim() : undefined;
  const status = typeof item.status === "string" ? item.status.trim() : "";
  if (!accountNumber || !/^\d{10}$/.test(accountNumber)
    || !accountName || !bankName || !status) {
    throw new Error("The wallet account details could not be verified.");
  }
  return { accountNumber, accountName, bankName, bankCode, status };
}
export function decodeLedger(value: unknown): WalletEntry[] {
  if (!Array.isArray(value)) throw new Error("Wallet history could not be read.");
  const ids = new Set<string>();
  return value.map(value => {
    const item = object(value);
    if (!Number.isSafeInteger(item.id) || item.id <= 0 || ids.has(String(item.id)) || !["Credit", "Debit"].includes(item.entryType)
      || !["Pending", "Posted", "Reversed"].includes(item.status) || typeof item.amount !== "number" || !Number.isFinite(item.amount)
      || item.entryType === "Credit" && item.amount < 0 || item.entryType === "Debit" && item.amount > 0
      || typeof item.source !== "string" || typeof item.createdAt !== "string" || !Number.isFinite(Date.parse(item.createdAt))
      || item.description !== null && typeof item.description !== "string") throw new Error("Wallet history contains an invalid entry.");
    ids.add(String(item.id));
    return { id: String(item.id), amount: item.amount, entryType: item.entryType, status: item.status, source: item.source, description: item.description || "", createdAt: item.createdAt };
  });
}
export function validatePayment(draft: PaymentDraft) {
  if (!Number.isSafeInteger(draft.amountKobo) || draft.amountKobo <= 0 || draft.amountKobo > 100000000) throw new Error("The transfer amount is outside the allowed range.");
  if (draft.kind === "user") {
    if (!/^TSP-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(draft.paymentId) || draft.note.length > 100) throw new Error("Check the payment ID and keep the note within 100 characters.");
  } else if (draft.kind !== "bank" || !/^\d+$/.test(draft.bankCode) || !/^\d{10}$/.test(draft.accountNumber)) throw new Error("Enter a bank code and a 10-digit account number.");
}
export function decodeReceipt(response: ApiResponse, kind: PaymentDraft["kind"]): PaymentReceipt {
  if (![200, 202, 400, 502].includes(response.status)) {
    throw walletError(response.status, response.data);
  }

  const item = object(response.data);

  // If 400 and not legacy object with InsufficientFunds/RecipientNotVerified status, throw structured walletError
  if (response.status === 400 && item.status !== "InsufficientFunds" && item.status !== "RecipientNotVerified") {
    throw walletError(400, item);
  }

  const allowed: Record<number, string[]> = {
    200: ["Completed", "Pending", "Failed"],
    202: ["Pending"],
    400: ["InsufficientFunds", "RecipientNotVerified"],
    502: ["Failed"],
  };

  const statusStr = String(item.status || (response.status === 202 ? "Pending" : "")).trim();
  if (!allowed[response.status]?.includes(statusStr)) {
    throw walletError(response.status, item);
  }

  const reference = typeof item.reference === "string" ? item.reference.trim() : "";
  if (!["InsufficientFunds", "RecipientNotVerified"].includes(statusStr) && !reference) {
    throw walletError(response.status, item);
  }

  if (item.recipientName !== null && item.recipientName !== undefined && typeof item.recipientName !== "string") {
    throw walletError(response.status, item);
  }

  if (kind === "user" && response.status === 200 && statusStr === "Completed") {
    if (!Number.isSafeInteger(item.amountKobo) || (item.amountKobo as number) <= 0) {
      throw new Error("The payment result could not be verified. Check the same payment again.");
    }
  }

  return {
    reference,
    status: statusStr as PaymentReceipt["status"],
    recipientName: typeof item.recipientName === "string" ? item.recipientName : null,
    ...(kind === "user" && statusStr === "Completed" && typeof item.amountKobo === "number" ? { amountKobo: item.amountKobo } : {}),
  };
}
export type BankItem = { code: string; name: string };
export type ResolvedAccount = { accountName: string; accountNumber: string; bankCode: string };

export function decodeBankList(value: unknown): BankItem[] {
  if (!Array.isArray(value)) throw new Error("Bank list could not be loaded.");
  return value
    .filter(item => item && typeof item === "object" && typeof item.code === "string" && typeof item.name === "string")
    .map(item => ({ code: item.code.trim(), name: item.name.trim() }));
}

export function decodeResolvedAccount(value: unknown, bankCode: string, accountNumber: string): ResolvedAccount {
  const item = object(value);
  const accountName = String(item.accountName || item.account_name || item.name || item.data?.account_name || "").trim();
  if (!accountName) {
    throw new Error(typeof item.message === "string" ? item.message : "Could not verify recipient account name.");
  }
  return { accountName, accountNumber, bankCode };
}

export const walletApi = {
  async balance(request: ApiRequest) { const r = await request("/api/wallet/balance"); if (r.status !== 200) throw walletError(r.status); return decodeBalance(r.data); },
  async ledger(request: ApiRequest) { const r = await request("/api/wallet/ledger?limit=50"); if (r.status !== 200) throw walletError(r.status); return decodeLedger(r.data); },
  async account(request: ApiRequest): Promise<WalletAccount | null> {
    const r = await request("/api/wallet/account");
    if (r.status === 404) return null;
    if (r.status !== 200) throw walletError(r.status);
    return decodeAccount(r.data);
  },
  async banks(request: ApiRequest): Promise<BankItem[]> {
    const r = await request("/api/wallet/banks");
    if (r.status !== 200) throw walletError(r.status);
    return decodeBankList(r.data);
  },
  async resolveAccount(bankCode: string, accountNumber: string, request: ApiRequest): Promise<ResolvedAccount> {
    if (!/^\d+$/.test(bankCode) || !/^\d{10}$/.test(accountNumber)) {
      throw new Error("Enter a bank code and a 10-digit account number.");
    }
    const r = await request(`/api/wallet/resolve-account?bankCode=${encodeURIComponent(bankCode)}&accountNumber=${encodeURIComponent(accountNumber)}`);
    if (r.status === 404) {
      const msg = r.data && typeof r.data === "object" && typeof (r.data as any).message === "string" ? (r.data as any).message : "Account number could not be verified for this bank.";
      throw new Error(msg);
    }
    if (r.status !== 200) throw walletError(r.status);
    return decodeResolvedAccount(r.data, bankCode, accountNumber);
  },
  async pay(draft: PaymentDraft, key: string, request: ApiRequest) {
    validatePayment(draft);
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) throw new Error("Invalid payment reference.");
    const { kind, ...body } = draft;
    const response = await request(kind === "user" ? "/api/wallet/send" : "/api/wallet/transfer", { method: "POST", body: JSON.stringify({ ...body, idempotencyKey: key }) });
    const receipt = decodeReceipt(response, kind);
    if (receipt.amountKobo !== undefined && receipt.amountKobo !== draft.amountKobo) throw new Error("The returned amount does not match. Check the same payment again.");
    return receipt;
  },
  async status(key: string, request: ApiRequest, kind: PaymentDraft["kind"] = "bank") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) throw new Error("Invalid payment reference.");
    const response = await request("/api/wallet/transfer/" + key);
    if (response.status === 404) return null;
    if (response.status === 200 && !response.data) return null;
    return decodeReceipt(response, kind);
  },
};
