export const spendingCategories = [
  "Food & Dining",
  "Transport",
  "Shopping",
  "Bills & Utilities",
  "Entertainment",
  "Other",
] as const;

export const paymentMethods = ["Card", "Cash", "Transfer", "USSD"] as const;
export type SpendingCategory = (typeof spendingCategories)[number];
export type PaymentMethod = (typeof paymentMethods)[number];
export type TransactionSource = "Manual" | "Sms" | "BankSync" | "Wallet" | "Unknown";

export type ClassifiedTransaction = {
  source: TransactionSource;
  paymentMethod: PaymentMethod | null;
  spendingCategory: SpendingCategory | null;
};

export function normalizePaymentMethod(value: unknown): PaymentMethod | null {
  if (typeof value !== "string") return null;
  const match = paymentMethods.find(method => method.toLowerCase() === value.trim().toLowerCase());
  return match || null;
}

export function normalizeSpendingCategory(value: unknown): SpendingCategory | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (normalized === "Others") return "Other";
  return spendingCategories.find(category => category.toLowerCase() === normalized.toLowerCase()) || null;
}

export function classifyTransaction(input: {
  source?: unknown;
  paymentMethodName?: unknown;
  method?: unknown;
  categoryName?: unknown;
  category?: unknown;
}): ClassifiedTransaction {
  const sourceValue = typeof input.source === "string" ? input.source.trim() : "";
  const source = sourceValue === "Manual" || sourceValue === "Sms" || sourceValue === "BankSync" || sourceValue === "Wallet"
    ? sourceValue
    : "Unknown";
  return {
    source,
    paymentMethod: normalizePaymentMethod(input.paymentMethodName ?? input.method),
    spendingCategory: normalizeSpendingCategory(input.categoryName ?? input.category),
  };
}
