import type { NotificationItem } from '../store';
import type { financialIntelligence } from './intelligence';
import { insightRoute } from './navigation';
import { dateKey } from '../dates/selection';

export type InsightDelivery = { sent: string[]; lastAt: string | null };
export const emptyInsightDelivery = (): InsightDelivery => ({ sent: [], lastAt: null });

/** One significant observation per 24 hours; each threshold/direction once per month. */
export function nextInsightNotification(result: ReturnType<typeof financialIntelligence>, delivery: InsightDelivery, now = new Date()) {
  if (!result.data.totalsAvailable || result.data.historyLimited ||
    (delivery.lastAt && now.getTime() - Date.parse(delivery.lastAt) < 86400000)) return null;
  const month = dateKey(now).slice(0, 7);
  const candidates = result.all.filter(item => item.notificationKey).sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const candidate = candidates.find(item => !delivery.sent.includes(`${month}:${item.notificationKey}`));
  if (!candidate) return null;
  const key = `${month}:${candidate.notificationKey}`;
  const notification: NotificationItem = {
    id: `insight:${key}`, type: 'insight', title: candidate.previewTitle ?? candidate.title,
    description: candidate.text, timestamp: now.toISOString(), isUnread: true, referenceId: candidate.id,
    route: insightRoute({ section: candidate.section, insightId: candidate.id, startDate: dateKey(result.data.start), endDate: dateKey(result.data.end) }),
  };
  return { notification, delivery: { lastAt: now.toISOString(), sent: [...delivery.sent.filter(id => id.startsWith(month + ':')), key] } };
}
