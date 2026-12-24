import type { NotificationItem } from '../store';
import { emptyInsightDelivery, type InsightDelivery } from '../insights/delivery';

export type SavedInbox = { items: NotificationItem[]; insightDelivery: InsightDelivery };
/** Preserve legacy inbox arrays while keeping delivery receipts after a user clears notifications. */
export function decodeInbox(raw: string | null): SavedInbox {
  const value: unknown = raw ? JSON.parse(raw) : [];
  const envelope = !Array.isArray(value) && value && typeof value === 'object' ? value as Record<string, unknown> : null;
  const items = envelope ? envelope.items : value;
  if (!Array.isArray(items) || items.some(item => !item || typeof item.id !== 'string' || typeof item.title !== 'string' || typeof item.description !== 'string' || typeof item.timestamp !== 'string' || typeof item.isUnread !== 'boolean' || !['transaction', 'alert', 'insight', 'bill', 'system'].includes(item.type))) throw new Error('Invalid notification data');
  let insightDelivery = emptyInsightDelivery();
  const state = envelope?.insightDelivery as InsightDelivery | undefined;
  if (state) {
    if (!Array.isArray(state.sent) || state.sent.some(key => typeof key !== 'string') || (state.lastAt !== null && (typeof state.lastAt !== 'string' || !Number.isFinite(Date.parse(state.lastAt))))) throw new Error('Invalid insight delivery state');
    insightDelivery = state;
  }
  return { items, insightDelivery };
}
