import type { Wallet, Participant } from './ledger';

export type PlanningSection = 'budget' | 'savings' | 'ajo';
export type PlanningPreview = {
  section: PlanningSection;
  state: 'loading' | 'error' | 'empty' | 'ready';
  title: string;
  amount?: number;
  amountLabel?: string;
  target?: number;
  detail: string;
  count: number;
  progress?: number;
  progressLabel?: string;
  members?: Pick<Participant, 'tag' | 'displayName' | 'avatarUri' | 'userId'>[];
  membersLabel?: string;
};
const progress = (value: number, target: number) => target > 0 ? Math.max(0, Math.min(1, value / target)) : 0;
const recent = (value: { updatedAt?: string; createdAt?: string }) => Date.parse(value.updatedAt || value.createdAt || '') || 0;
const tag = (value: string) => value.trim().replace(/^@/, '').toLowerCase();
const emptyCopy = { budget: 'Give your spending money a purpose.', savings: 'Start putting money towards something.', ajo: 'Save together with people you trust.' };

/** Read-only presentation of the existing server-backed plans. Never reserves funds. */
export function mainPlanningPreview(section: PlanningSection, wallet: Wallet | null, error: string | null, selfTag = '', day = new Date().toISOString().slice(0, 10)): PlanningPreview {
  const base = { section, count: 0 };
  if (error || wallet?.planningErrors?.[section]) return { ...base, state: 'error', title: 'Temporarily unavailable', detail: 'Open this section to retry.' };
  if (!wallet) return { ...base, state: 'loading', title: 'Loading your plans', detail: '' };
  const empty: PlanningPreview = { ...base, state: 'empty', title: emptyCopy[section], detail: 'Tap to get started' };
  if (section === 'budget') {
    if (!wallet.backend) return { ...base, state: 'error', title: 'Budgets unavailable', detail: 'Open Budgets to refresh.' };
    const current = (item: Wallet['budgets'][number]) => item.startDate <= day && (!item.endDate || item.endDate >= day);
    const budgets = wallet.budgets.filter(item => item.status === 'active').sort((a, b) => Number(current(b)) - Number(current(a)) || recent(b) - recent(a) || b.spentAmount - a.spentAmount || b.remainingAmount - a.remainingAmount || a.id.localeCompare(b.id));
    const budget = budgets[0];
    return budget ? { ...base, state: 'ready', count: budgets.length, title: budget.name, amount: budget.remainingAmount, target: budget.allocatedAmount, amountLabel: 'Remaining in this plan', detail: budget.category,
      progress: progress(budget.spentAmount, budget.allocatedAmount), progressLabel: `${Math.round(progress(budget.spentAmount, budget.allocatedAmount) * 100)}% spent` } : empty;
  }
  if (section === 'savings') {
    const goals = (wallet.savings || []).filter(item => item.status !== 'archived').sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || Number(b.kind === 'joint') - Number(a.kind === 'joint') || recent(b) - recent(a) || b.saved - a.saved || a.id.localeCompare(b.id));
    const goal = goals[0];
    if (!goal) return empty;
    const members = (goal.participants || []).filter(member => member.status !== 'declined').map(member => ({ tag: member.tag, displayName: member.displayName, avatarUri: member.avatarUri, userId: member.userId }));
    const ownerTag = goal.ownerTag || (goal.kind === 'personal' ? selfTag : '');
    if (ownerTag && !members.some(member => tag(member.tag) === tag(ownerTag))) members.unshift({ tag: ownerTag, displayName: undefined, avatarUri: undefined, userId: undefined });
    return { ...base, state: 'ready', count: goals.length, title: goal.name, amount: goal.saved, target: goal.target, amountLabel: 'Recorded savings', detail: goal.status === 'completed' ? 'Goal completed' : 'Towards your next milestone', progress: progress(goal.saved, goal.target), progressLabel: `${Math.round(progress(goal.saved, goal.target) * 100)}% of goal`, members, membersLabel: goal.kind === 'joint' ? 'Saving together' : 'Your savings' };
  }
  const needsContribution = (circle: NonNullable<Wallet['circles']>[number]) => circle.serverStatus?.isGroupFullyFormed && circle.serverStatus.members.some(member => tag(member.tallyTag) === tag(selfTag) && member.contributionStatus !== 'Paid');
  const circles = (wallet.circles || []).filter(circle => circle.trackingMode === 'external' && circle.status === 'active' && circle.serverStatus).sort((a, b) => Number(!!needsContribution(b)) - Number(!!needsContribution(a)) || recent(b) - recent(a) || a.id.localeCompare(b.id));
  const circle = circles[0], status = circle?.serverStatus;
  if (!circle || !status) return empty;
  const paid = status.members.filter(member => member.contributionStatus === 'Paid').length;
  return { ...base, state: 'ready', count: circles.length, title: circle.name, amount: circle.contribution, amountLabel: 'Your contribution',
    detail: circle.frequency === 'biweekly' ? 'Every 2 weeks' : circle.frequency === 'weekly' ? 'Every week' : 'Every month',
    progress: progress(status.isGroupFullyFormed ? paid : status.memberCount, status.maxMembers),
    progressLabel: status.isGroupFullyFormed ? `${paid}/${status.maxMembers} contributions recorded` : `Waiting for members · ${status.memberCount}/${status.maxMembers} joined`,
    members: status.members.map(member => {
      const participant = circle.participants?.find(person => person.userId && person.userId === String(member.userId) || tag(person.tag) === tag(member.tallyTag));
      return { tag: member.tallyTag, displayName: member.fullName, userId: member.userId === undefined ? participant?.userId : String(member.userId), avatarUri: member.avatarUri ?? participant?.avatarUri };
    }), membersLabel: 'Your circle',
  };
}

/** Enrich only the selected card's real participants, never a device-wide profile cache. */
export function withPreviewProfile(preview: PlanningPreview, self: NonNullable<PlanningPreview['members']>[number]): PlanningPreview {
  if (preview.state !== 'ready') return preview;
  const members = preview.section === 'budget' ? [self] : [...(preview.members || [])];
  const isSelf = (member: typeof self) => !!tag(self.tag) && tag(member.tag) === tag(self.tag) || !!self.userId && member.userId === self.userId;
  const unique: typeof members = [];
  for (const member of members) {
    if (unique.some(other => !!tag(member.tag) && tag(other.tag) === tag(member.tag) || !!member.userId && other.userId === member.userId)) continue;
    // Explicitly clear an old participant photo when the current profile has no photo.
    unique.push(isSelf(member) ? { ...member, displayName: self.displayName || member.displayName, avatarUri: self.avatarUri } : member);
  }
  unique.sort((a, b) => Number(isSelf(b)) - Number(isSelf(a)));
  return { ...preview, members: unique, membersLabel: preview.section === 'budget' ? 'Your budget' : preview.membersLabel };
}
