export type FinancialAccountScope =
  | { kind: "all"; id: "all" }
  | { kind: "wallet"; id: "wallet" }
  | { kind: "bank"; id: string };

export const ALL_ACCOUNTS: FinancialAccountScope = { kind: "all", id: "all" };
export const WALLET_ACCOUNT: FinancialAccountScope = { kind: "wallet", id: "wallet" };
export const bankAccountScope = (id: string): FinancialAccountScope => ({ kind: "bank", id });

let snapshot: FinancialAccountScope = ALL_ACCOUNTS;
const listeners = new Set<() => void>();

export function getFinancialAccountScope() {
  return snapshot;
}

export function subscribeFinancialAccountScope(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setFinancialAccountScope(scope: FinancialAccountScope) {
  if (scope.kind === "bank" && (!scope.id.trim() || !/^[1-9]\d*$/.test(scope.id))) {
    throw new Error("Choose a valid linked financial account.");
  }
  if (snapshot.kind === scope.kind && snapshot.id === scope.id) return;
  snapshot = scope;
  listeners.forEach(listener => listener());
}

export function financialAccountScopeKey(scope: FinancialAccountScope = snapshot) {
  if (scope.kind === "all") return "all";
  return `${scope.kind}:${scope.id}`;
}
