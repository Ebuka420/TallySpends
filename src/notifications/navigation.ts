import { insightDestination } from '../insights/navigation';

/** Only app-owned destinations may be opened from an untrusted push payload. */
export function notificationTarget(data: Record<string, unknown> | undefined, owner: string | null) {
  if (!owner) return null;
  if (!data || data.ownerScope !== owner) return '/notifications' as const;
  const route = data.route ?? data.screen;
  if (route === '/insights') return { pathname: '/insights' as const, params: insightDestination(data) };
  const allowed = ['/notifications', '/(tabs)/expenses', '/(tabs)/budget', '/budgetspending', '/savingsprogress', '/ajo', '/settings-security'] as const;
  return allowed.find(path => path === route) || '/notifications';
}
