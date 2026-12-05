export type RecipientCandidate = {
  accountNumber: string;
  bankCode?: string;
  displayName?: string;
  source: "Wallet" | "Bank" | "Manual";
  lastUsedAt?: string;
};

export type InternalTransferMatch = {
  candidate: RecipientCandidate;
  confidence: "exact" | "likely";
};

export function sortRecipientCandidates(candidates: readonly RecipientCandidate[]): RecipientCandidate[] {
  return [...candidates].sort((a, b) => {
    const time = (value: RecipientCandidate) => value.lastUsedAt ? Date.parse(value.lastUsedAt) || 0 : 0;
    return time(b) - time(a) || a.accountNumber.localeCompare(b.accountNumber);
  });
}

export function reconcileInternalRecipient(
  accountNumber: string,
  candidates: readonly RecipientCandidate[],
): InternalTransferMatch | null {
  const normalized = accountNumber.replace(/\D/g, "");
  if (!/^\d{10}$/.test(normalized)) return null;
  const exact = candidates.find(candidate =>
    candidate.accountNumber.replace(/\D/g, "") === normalized
    && (candidate.source === "Wallet" || candidate.source === "Bank")
  );
  if (exact) return { candidate: exact, confidence: "exact" };
  return null;
}

export function quickSortCategories<T extends { category?: unknown }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort((a, b) => {
    const aName = typeof a.category === "string" ? a.category : "Other";
    const bName = typeof b.category === "string" ? b.category : "Other";
    return aName.localeCompare(bName);
  });
}
