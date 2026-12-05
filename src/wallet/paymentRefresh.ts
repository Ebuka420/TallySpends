export async function refreshAfterPayment(
  reloadWallet: () => Promise<void>,
  refreshTransactions: (force: boolean) => Promise<unknown>,
): Promise<void> {
  await Promise.all([reloadWallet(), refreshTransactions(true)]);
}
