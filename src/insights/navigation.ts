import { insightSections, type InsightSection } from './intelligence';
import { parseDateKey } from '../dates/selection';

export type InsightDestination = { section?: InsightSection; insightId?: string; accountId?: string; startDate?: string; endDate?: string };
export function insightDestination(value: Record<string, unknown>): InsightDestination {
  const result: InsightDestination = {};
  if (insightSections.includes(value.section as InsightSection)) result.section = value.section as InsightSection;
  if (typeof value.insightId === 'string' && value.insightId.length <= 240 && !/[\u0000-\u001f]/.test(value.insightId)) result.insightId = value.insightId;
  if (typeof value.accountId === 'string' && /^[\w:-]{1,100}$/.test(value.accountId)) result.accountId = value.accountId;
  const start = parseDateKey(value.startDate), end = parseDateKey(value.endDate);
  if (start && end && start <= end) { result.startDate = value.startDate as string; result.endDate = value.endDate as string; }
  return result;
}
export function insightRoute(value: InsightDestination) {
  const params = insightDestination(value);
  const query = Object.entries(params).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return `/insights${query ? '?' + query : ''}`;
}
