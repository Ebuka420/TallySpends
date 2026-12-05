const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mainPlanningPreview, withPreviewProfile } = require('./mainPreview.ts');
const day = '2026-12-05';
const wallet = () => ({ userId: 'test', openingBalance: 0, backend: { totalAmount: 0 }, budgets: [], savings: [], circles: [] });
const budget = (id, patch = {}) => ({ id, name: id, category: 'Food', status: 'active', allocatedAmount: 5000000, remainingAmount: 4200000, spentAmount: 800000, startDate: '2026-12-01', endDate: '2026-12-31', ...patch });
const goal = (id, patch = {}) => ({ id, name: id, kind: 'personal', status: 'active', target: 100000, saved: 25000, ...patch });
const circle = (id, patch = {}) => ({ id, name: id, status: 'active', trackingMode: 'external', frequency: 'weekly', contribution: 4500000, serverStatus: { memberCount: 2, maxMembers: 5, isGroupFullyFormed: false, members: [{ tallyTag: 'tester', fullName: 'Test User', contributionStatus: 'Pending' }, { tallyTag: 'member', fullName: 'Member', contributionStatus: 'Paid' }] }, ...patch });
const preview = (section, state, error = null) => mainPlanningPreview(section, state, error, 'tester', day);

test('new accounts show three honest empty cards with no invented amounts', () => {
  for (const section of ['budget', 'savings', 'ajo']) {
    const card = preview(section, wallet());
    assert.equal(card.state, 'empty'); assert.equal(card.amount, undefined); assert.equal(card.progress, undefined);
  }
});
test('loading and unavailable states are distinct from empty and isolate service errors', () => {
  assert.equal(preview('budget', null).state, 'loading');
  assert.equal(preview('budget', null, 'Network error').state, 'error');
  const state = wallet(); state.planningErrors = { budget: 'Unavailable' }; state.savings = [goal('Laptop')];
  assert.equal(preview('budget', state).state, 'error');
  assert.equal(preview('savings', state).title, 'Laptop');
  assert.equal(preview('ajo', state).state, 'empty');
});
test('current budgets outrank older plans and selection does not mutate balances or ordering', () => {
  const state = wallet();
  state.budgets = [budget('Archived', { status: 'archived' }), budget('Older', { endDate: '2026-11-30', spentAmount: 9999999 }), budget('Food')];
  const before = JSON.stringify(state), card = preview('budget', state);
  assert.equal(card.title, 'Food'); assert.equal(card.amount, 4200000); assert.equal(card.progress, .16);
  assert.equal(JSON.stringify(state), before);
});
test('zero and overspent budgets remain actual activity without invalid progress values', () => {
  const state = wallet(); state.budgets = [budget('Zero', { allocatedAmount: 0, remainingAmount: 0, spentAmount: 0 })];
  assert.equal(preview('budget', state).amount, 0); assert.equal(preview('budget', state).state, 'ready');
  state.budgets = [budget('Food', { remainingAmount: -500, spentAmount: 5000500 })];
  assert.equal(preview('budget', state).amount, -500); assert.equal(preview('budget', state).progress, 1);
});
test('savings prefer active personal goals, retain completed activity, and exclude archived goals', () => {
  const state = wallet(); state.savings = [goal('Done', { status: 'completed', saved: 100000 }), goal('Archived', { status: 'archived' }), goal('Laptop', { saved: 0 })];
  assert.equal(preview('savings', state).title, 'Laptop'); assert.equal(preview('savings', state).amount, 0);
  state.savings = [goal('Done', { status: 'completed', saved: 100000 })];
  assert.equal(preview('savings', state).detail, 'Goal completed');
});
test('Ajo previews show real members, frequency and pending collection status', () => {
  const state = wallet(); state.circles = [circle('Gathering', { frequency: 'biweekly' })];
  const card = preview('ajo', state);
  assert.equal(card.title, 'Gathering'); assert.equal(card.amount, 4500000); assert.equal(card.detail, 'Every 2 weeks');
  assert.equal(card.members[0].displayName, 'Test User'); assert.match(card.progressLabel, /2\/5 joined/);
});
test('Ajo needing this user contribution takes priority and legacy demo circles never appear', () => {
  const state = wallet(); const due = circle('Due'); due.serverStatus.isGroupFullyFormed = true;
  state.circles = [circle('Demo', { trackingMode: 'legacy-demo' }), circle('Waiting'), due];
  const card = preview('ajo', state);
  assert.equal(card.title, 'Due'); assert.match(card.progressLabel, /1\/5 contributions recorded/); assert.equal(card.count, 2);
  state.circles = [circle('Demo', { trackingMode: 'legacy-demo' })]; assert.equal(preview('ajo', state).state, 'empty');
});

test('joint savings previews show the owner and real participants, without declined members or duplicate self', () => {
  const state = wallet();
  state.savings = [goal('Personal'), goal('Together', { kind: 'joint', ownerTag: 'tester', participants: [
    { tag: 'member', status: 'accepted', displayName: 'Member', avatarUri: 'https://example.test/member.jpg' },
    { tag: '@TESTER', status: 'accepted', avatarUri: 'https://example.test/old-self.jpg' },
    { tag: 'declined', status: 'declined' },
  ] })];
  const before = JSON.stringify(state);
  const card = withPreviewProfile(preview('savings', state), { tag: 'tester', displayName: 'My Name', avatarUri: 'https://example.test/me.jpg' });
  assert.equal(card.title, 'Together'); assert.equal(card.membersLabel, 'Saving together');
  assert.equal(card.members.length, 2); assert.equal(card.members[0].displayName, 'My Name');
  assert.equal(card.members[0].avatarUri, 'https://example.test/me.jpg');
  assert.equal(card.members[1].avatarUri, 'https://example.test/member.jpg');
  assert.equal(JSON.stringify(state), before);
});

test('personal savings and funded budget previews use the current profile, while empty cards stay empty', () => {
  const state = wallet(); state.savings = [goal('Laptop', { ownerTag: 'tester' })];
  const self = { tag: 'tester', displayName: 'Test User', avatarUri: 'https://example.test/me.jpg' };
  assert.equal(withPreviewProfile(preview('savings', state), self).members[0].avatarUri, self.avatarUri);
  state.budgets = [budget('Food')];
  assert.equal(withPreviewProfile(preview('budget', state), self).members[0].avatarUri, self.avatarUri);
  assert.equal(withPreviewProfile(preview('ajo', wallet()), self).members, undefined);
});

test('Ajo preserves provided photos, puts self first, clears removed self photos and never invents membership', () => {
  const state = wallet(); const group = circle('Together');
  group.serverStatus.members.reverse();
  group.serverStatus.members[0].avatarUri = 'https://example.test/member.jpg';
  group.participants = [{ tag: 'tester', avatarUri: 'https://example.test/old-self.jpg', status: 'accepted' }];
  state.circles = [group];
  const card = withPreviewProfile(preview('ajo', state), { tag: 'tester', displayName: 'Test User' });
  assert.equal(card.members.length, 2); assert.equal(card.members[0].tag, 'tester');
  assert.equal(card.members[0].avatarUri, undefined); assert.equal(card.members[1].avatarUri, 'https://example.test/member.jpg');
  assert.equal(withPreviewProfile(preview('ajo', state), { tag: 'outsider', avatarUri: 'https://example.test/not-a-member.jpg' }).members.length, 2);
});
