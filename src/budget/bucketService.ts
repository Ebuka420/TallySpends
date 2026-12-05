import type { ApiRequest } from '../network';
import type { BucketCommand, BucketSnapshot } from './buckets';

export const bucketIntegrationMessage = 'Budget funding is not available yet. You can save an unfunded draft; your wallet balance will stay unchanged.';

// Integration contract, NOT a speculative HTTP implementation. Existing /api/budgets
// endpoints only store limits and must never be used to implement these operations.
export type BucketOperation = {
  idempotencyKey: string;
  expectedRevision: string;
  command: BucketCommand;
};
export type BucketOperationResult =
  | { status: 'pending'; idempotencyKey: string }
  | { status: 'rejected'; idempotencyKey: string; message: string }
  | { status: 'completed'; idempotencyKey: string; snapshot: BucketSnapshot };
export interface BucketGateway {
  read(request: ApiRequest): Promise<BucketSnapshot>;
  // Atomic wallet + bucket ledger mutation. Pay requires normal transfer authorization.
  // Persist the operation before sending; resolve unknown results by key, not a new POST.
  execute(request: ApiRequest, operation: BucketOperation): Promise<BucketOperationResult>;
  status(request: ApiRequest, idempotencyKey: string): Promise<BucketOperationResult>;
}

// Deliberately unavailable until the server supports reservations and atomic payments.
// Adding an adapter also requires a durable operation journal and account/PIN checks.
export const bucketService = {
  available: false as const,
  async read(): Promise<BucketSnapshot | null> { return null; },
  async execute(_operation: BucketOperation): Promise<BucketOperationResult> {
    throw new Error(bucketIntegrationMessage);
  },
};
