import type { LinkedBankAccount } from "./backend";

export const OVERVIEW_ID = "tallyspends-overview";
export const WALLET_SELECTION_KEY = "wallet";
export const bankSelectionKey = (accountId: string) => `bank:${encodeURIComponent(accountId)}`;
export type CarouselCard = { id: string; selectionKey: string; account?: LinkedBankAccount; key?: string };
export function carouselAccounts(accounts: readonly LinkedBankAccount[]): CarouselCard[] {
  return [
    // The wallet remains reachable while its balance is loading or unavailable.
    { id: OVERVIEW_ID, selectionKey: WALLET_SELECTION_KEY },
    ...accounts.map(account => ({ id: account.id, selectionKey: bankSelectionKey(account.id), account })),
  ];
}
export function carouselRenderKeys(selectionKeys: readonly string[]) {
  const actual = selectionKeys.map(key => `card:${key}`);
  if (actual.length < 2) return actual;
  return [`sentinel:before:${selectionKeys[selectionKeys.length - 1]}`, ...actual, `sentinel:after:${selectionKeys[0]}`];
}
export function carouselRenderCards(actual: readonly CarouselCard[]): Array<CarouselCard & { key: string }> {
  const keys = carouselRenderKeys(actual.map(card => card.selectionKey));
  if (actual.length < 2) return actual.map((card, index) => ({ ...card, key: keys[index] }));
  return [
    { ...actual[actual.length - 1], key: keys[0] },
    ...actual.map((card, index) => ({ ...card, key: keys[index + 1] })),
    { ...actual[0], key: keys[keys.length - 1] },
  ];
}
export function carouselMetrics(screenWidth: number) {
  const width = screenWidth * 0.91;
  return { width, height: width / 1.8, stride: width + 10, inset: (screenWidth - width) / 2, trailingInset: (screenWidth - width) / 2 };
}
export function cardIndexAtOffset(offset: number, stride: number, count: number) {
  if (count < 2 || !Number.isFinite(offset) || stride <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(offset / stride)));
}
export function circularCardIndex(index: number, count: number) {
  return count > 0 ? ((index % count) + count) % count : 0;
}
export function retainedSelection(selectionKey: string, accounts: LinkedBankAccount[]) {
  return selectionKey === WALLET_SELECTION_KEY || accounts.some(account => bankSelectionKey(account.id) === selectionKey)
    ? selectionKey : WALLET_SELECTION_KEY;
}

export const BANK_COLORS: Record<string, string> = {
  // Exact colours from official styles or the bundled bank-logo artwork.
  // Source notes: BANK_BRANDING.md. Do not darken these to fit the app theme.
  "access-bank": "#114185", "access-bank-diamond": "#114185", "alat-by-wema": "#C7001D",
  "asosavings": "#E22630", "cemcs-microfinance-bank": "#2390C9", "citibank-nigeria": "#003B70",
  "ecobank-nigeria": "#00577A", "ekondo-microfinance-bank": "#026635", "fidelity-bank": "#11237D",
  "first-bank-of-nigeria": "#162D4C", "first-city-monument-bank": "#5C2682", "globus-bank": "#242E64",
  "guaranty-trust-bank": "#D94F00", "heritage-bank": "#68AC48", "keystone-bank": "#133F77",
  "kuda-bank": "#40196D", "kuda-microfinance-bank": "#40196D", "kuda-mfb": "#40196D", "lotus-bank": "#2D1B79", "moniepoint-mfb-ng": "#0357EE", "paga": "#F16522",
  "palmpay": "#8F00FF", "polaris-bank": "#8934AD", "sparkle-microfinance-bank": "#8BC43F",
  "stanbic-ibtc-bank": "#00529B", "standard-chartered-bank": "#0072A9", "sterling-bank": "#DB353A",
  "taj-bank": "#D52A1D", "union-bank-of-nigeria": "#0AB8F2", "united-bank-for-africa": "#D71920",
  "wema-bank": "#981D87", "zenith-bank": "#ED1C24",
};
