const deletedOwners = new Set<string>();
const deletingOwners = new Set<string>();
const writes = new Map<string, Set<Promise<unknown>>>();

export function beginAccountDeletion(owner: string) {
  if (!owner.trim() || deletedOwners.has(owner)) throw new Error("This account is no longer available.");
  if (deletingOwners.has(owner)) throw new Error("Account deletion is already in progress.");
  deletingOwners.add(owner);
}

export function endAccountDeletion(owner: string) {
  deletingOwners.delete(owner);
}

export function hasAccountDeletionInProgress() {
  return deletingOwners.size > 0;
}

export function markAccountDeleted(owner: string) {
  deletedOwners.add(owner);
  deletingOwners.delete(owner);
}

export function assertAccountDataWritable(owner: string, allowDeleting = false) {
  if (!owner || deletedOwners.has(owner) || !allowDeleting && deletingOwners.has(owner)) {
    throw new Error(deletedOwners.has(owner) ? "This account has been deleted." : "This account is being deleted.");
  }
}

export function persistAccountData<T>(owner: string, write: () => Promise<T>): Promise<T> {
  assertAccountDataWritable(owner);
  const task = Promise.resolve().then(() => {
    assertAccountDataWritable(owner);
    return write();
  });
  let ownerWrites = writes.get(owner);
  if (!ownerWrites) writes.set(owner, ownerWrites = new Set());
  ownerWrites.add(task);
  void task.finally(() => {
    const active = writes.get(owner);
    active?.delete(task);
    if (active?.size === 0) writes.delete(owner);
  }).catch(() => {});
  return task;
}

export async function drainAccountDataWrites(owner: string) {
  while (writes.has(owner)) await Promise.allSettled([...writes.get(owner)!]);
}
