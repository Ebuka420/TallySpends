import { savePlanSchedule } from '../src/budget/scheduleStorage';
import { type PlanFrequency } from '../src/budget/schedule';
import SavedPlanSchedule from './SavedPlanSchedule';
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Alert, Pressable, Share, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BudgetFrame, BudgetCard, BudgetCopy, BudgetButton, BudgetLoading, AmountPad } from './BudgetUI';
import { PlanAmountCard, PlanDisclosure, PlanSteps } from './PlanningFlowUI';
import { BudgetSchedule, PlanningSheet, usePlanAction } from './PlanningUI';
import { FeatureAction, FeatureIcon, FeatureNote, FeatureProgress, FeatureRing, FeatureTabs, f } from './PlanningFeatureUI';
import { PersonAvatar } from './BudgetPeople';
import { useAppStore } from '../src/store';
import { useThemeTokens } from '../src/ThemeExperience';
import { minor, money, today, type AjoCircle } from '../src/budget/ledger';
import { operationId, runPlanCommand, joinAjoGroup } from '../src/budget/repository';
import type { ThemePalette } from '../src/theme';

const trackerCopy = 'Record contributions paid outside TallySpends. Recording a payment does not move wallet money.';
const tagKey = (tag: string) => tag.replace(/^@/, '').toLowerCase();

function CircleCard({ circle, theme, selfTag, onPress }: { circle: AjoCircle; theme: ThemePalette; selfTag: string; onPress: () => void }) {
  const status = circle.serverStatus;
  const next = status?.members.find(member => member.userId === status.currentPayoutRecipientUserId);
  const count = status?.memberCount ?? circle.participants.length;
  const capacity = status?.maxMembers ?? count;
  const paid = status?.members.filter(member => member.contributionStatus === 'Paid').length ?? 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={'Open ' + circle.name} onPress={onPress} style={[f.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
    <View style={f.row}><PersonAvatar person={{ tag: circle.name, displayName: circle.name }} theme={theme} size={44} /><View style={{ flex: 1, gap: 5 }}><Text style={[f.title, { color: theme.textPrimary }]}>{circle.name}</Text><Text style={[f.caption, { color: theme.textSecondary }]}>{circle.status === 'completed' ? 'Completed' : status?.isGroupFullyFormed ? 'Collection period: ' + status.currentPeriod : 'Waiting for members'}</Text></View><Ionicons name="chevron-forward" color={theme.textSecondary} size={18} /></View>
    {next && tagKey(next.tallyTag) === tagKey(selfTag) && <Text style={{ color: theme.accent, fontSize: 10, fontWeight: '700' }}>You are next to receive</Text>}
    <View style={f.between}><View style={{ flex: 1, gap: 4 }}><Text style={[f.value, { color: theme.textPrimary }]}>{money(circle.contribution)}</Text><Text style={[f.caption, { color: theme.textSecondary }]}>My contribution</Text></View><View style={{ flex: 1, gap: 4 }}><Text style={[f.value, { color: theme.textPrimary }]}>{money(circle.contribution * capacity)}</Text><Text style={[f.caption, { color: theme.textSecondary }]}>Target pot</Text></View><FeatureRing theme={theme} current={status?.isGroupFullyFormed ? paid : count} target={capacity} label={status?.isGroupFullyFormed ? 'Paid' : 'Members'} /></View>
  </Pressable>;
}

export function AjoList() {
  const router = useRouter();
  const { budgetWallet: wallet, ajoError, reloadBudgetWallet, profileTallyTag } = useAppStore();
  const theme = useThemeTokens();
  const { created } = useLocalSearchParams<{ created?: string }>();
  const [tabState, setTabState] = useState({ created, tab: 'Active' });
  const tab = tabState.created === created ? tabState.tab : 'Active';
  const setTab = (tab: string) => setTabState({ created, tab });
  const [groupId, setGroupId] = useState(''), [accepted, setAccepted] = useState(false);
  const action = usePlanAction(), operation = useRef(operationId());
  const circles = wallet?.circles || [], active = circles.filter(circle => circle.status === 'active').sort((a, b) => Number(b.id === created) - Number(a.id === created));
  const completed = circles.filter(circle => circle.status === 'completed');
  const recorded = active.reduce((sum, circle) => sum + circle.contribution * (circle.serverStatus?.members.filter(m => m.contributionStatus === 'Paid').length ?? 0), 0);
  const due = active.filter(circle => circle.serverStatus?.isGroupFullyFormed && circle.serverStatus.members.some(m => tagKey(m.tallyTag) === tagKey(profileTallyTag) && m.contributionStatus !== 'Paid')).length;
  return <BudgetFrame title="Ajo Circles" contentKey={created} backLabel="Budget" theme={theme} backTo="/(tabs)/budget" action={<FeatureAction theme={theme} title="Add" onPress={() => router.push('/ajo-create')} />}>
    <BudgetCopy theme={theme}>Your people. Your turn.</BudgetCopy>
    {!wallet || ajoError ? <BudgetLoading theme={theme} error={ajoError} retry={reloadBudgetWallet} /> : <>
      <View style={[f.card, { backgroundColor: theme.surface, borderColor: theme.border }]}><Text style={[f.section, { color: theme.textPrimary }]}>Your Ajo summary</Text><View style={f.row}>{[
        { icon: 'wallet-outline' as const, value: money(recorded), label: 'Recorded this cycle' },
        { icon: 'people-outline' as const, value: String(active.length), label: 'Active Ajos' },
        { icon: 'time-outline' as const, value: String(due), label: 'Contributions due' },
      ].map(item => <View key={item.label} style={{ flex: 1, alignItems: 'center', gap: 8 }}><FeatureIcon theme={theme} name={item.icon} size={32} /><Text adjustsFontSizeToFit numberOfLines={1} style={[f.value, { color: theme.textPrimary }]}>{item.value}</Text><Text style={{ color: theme.textSecondary, fontSize: 10, textAlign: 'center' }}>{item.label}</Text></View>)}</View></View>
      <FeatureTabs theme={theme} values={['Active', 'Completed', 'Invitations']} selected={tab} onChange={setTab} />
      {tab !== 'Invitations' ? <>
        <Text style={[f.section, { color: theme.textPrimary }]}>{tab} circles</Text>
        {tab === 'Active' && !active.length && <View style={[f.card, { backgroundColor: theme.surface, borderColor: theme.border }]}><FeatureIcon theme={theme} name="people-outline" /><Text style={[f.title, { color: theme.textPrimary }]}>Your first circle starts here</Text><BudgetCopy theme={theme}>Create an Ajo with your people, or use an invitation to join an existing group.</BudgetCopy><BudgetButton theme={theme} title="Create Ajo" onPress={() => router.push('/ajo-create')} /></View>}
        {(tab === 'Active' ? active : completed).map(circle => <CircleCard key={circle.id} circle={circle} theme={theme} selfTag={profileTallyTag} onPress={() => router.push({ pathname: '/ajo-details', params: { id: circle.id } })} />)}
        {tab === 'Completed' && !completed.length && <BudgetCard theme={theme}><BudgetCopy theme={theme}>Completed circles will appear here when the service marks them complete.</BudgetCopy></BudgetCard>}
      </> : <View style={[f.card, { backgroundColor: theme.surface, borderColor: theme.border }]}><FeatureIcon theme={theme} name="mail-open-outline" /><Text style={[f.title, { color: theme.textPrimary }]}>Have an invitation?</Text><BudgetCopy theme={theme}>Enter the group ID shared by your organiser. Invitations are currently shared outside the app.</BudgetCopy><TextInput accessibilityLabel="Ajo group ID" placeholder="Group ID" placeholderTextColor={theme.textSecondary} keyboardType="number-pad" value={groupId} onChangeText={text => { setGroupId(text); setAccepted(false); operation.current = operationId(); }} style={[f.input, { color: theme.textPrimary, borderColor: theme.border }]} /><Pressable accessibilityRole="checkbox" accessibilityState={{ checked: accepted }} onPress={() => setAccepted(!accepted)} style={[f.row, { paddingVertical: 8 }]}><Ionicons name={accepted ? 'checkbox' : 'square-outline'} size={24} color={theme.accent} /><Text style={[f.caption, { flex: 1, color: theme.textSecondary }]}>I have confirmed the contribution, schedule and payout arrangement with the organiser and agree to join.</Text></Pressable><BudgetButton theme={theme} title={action.busy ? 'Joining…' : 'Join Ajo'} disabled={!/^\d+$/.test(groupId) || !accepted || action.busy} onPress={() => action.run(() => joinAjoGroup(groupId, operation.current), () => router.push({ pathname: '/ajo-details', params: { id: groupId } }))} />{action.error ? <BudgetCopy theme={theme} error>{action.error}</BudgetCopy> : null}</View>}
      <PlanDisclosure theme={theme} title="How Ajo works" subtitle="A clear record of everyone’s turn"><BudgetCopy theme={theme}>{trackerCopy}</BudgetCopy></PlanDisclosure>
      <BudgetButton theme={theme} secondary title="Refresh Ajos" onPress={reloadBudgetWallet} />
    </>}
  </BudgetFrame>;
}

export function AjoCreate() {
  const router = useRouter();
  const { budgetWallet: wallet, ajoError, reloadBudgetWallet, profileTallyTag, profileFullName, profileImage } = useAppStore();
  const theme = useThemeTokens();
  const [name, setName] = useState(''), [amount, setAmount] = useState(''), [draft, setDraft] = useState(''), [frequency, setFrequency] = useState<'weekly' | 'monthly'>('monthly'), [pad, setPad] = useState(false), [step, setStep] = useState(0);
  const action = usePlanAction(), operation = useRef(operationId());
  let value = 0; try { value = minor(amount); } catch {}
  const [start, setStart] = useState(today()), [draftStart, setDraftStart] = useState(today());
  const [draftFrequency, setDraftFrequency] = useState<PlanFrequency>('monthly');
  const previous = () => step ? setStep(step - 1) : router.dismissTo('/ajo');
  return <BudgetFrame title={step === 2 ? 'Review your circle' : 'New circle'} backLabel="Ajo Circles" theme={theme} onBack={previous} backDisabled={action.busy}>
    {!wallet || ajoError ? <BudgetLoading theme={theme} error={ajoError} retry={reloadBudgetWallet} /> : <>
      <PlanSteps theme={theme} step={step} titles={['A name, an amount and a rhythm.', 'Bring your people together', 'Review your circle']} />
      {step === 0 && <>
        <TextInput accessibilityLabel="Circle name" placeholder="Circle name" placeholderTextColor={theme.textSecondary} value={name} maxLength={50} onChangeText={text => { setName(text); operation.current = operationId(); }} style={[f.input, { color: theme.textPrimary, borderColor: theme.border, backgroundColor: theme.surface }]} />
        <PlanAmountCard theme={theme} label="Each person contributes" amount={value} onPress={() => { setDraft(amount); setDraftFrequency(frequency); setDraftStart(start); setPad(true); }} />
        <BudgetSchedule theme={theme} frequency={frequency} start={start} frequencies={['weekly', 'monthly']} note="Choose a planned contribution day. The group cycle starts after everyone joins." onChange={(next, day) => { setFrequency(next === 'weekly' ? 'weekly' : 'monthly'); setStart(day); operation.current = operationId(); }} />
        <BudgetCard theme={theme}><View style={f.row}><Ionicons name="calendar-outline" size={19} color={theme.accent} /><Text style={{ color: theme.textPrimary, fontWeight: '600' }}>First collection</Text></View><BudgetCopy theme={theme}>Preferred start: {start}. This preference is saved on this device. The group cycle starts when all five members have joined.</BudgetCopy></BudgetCard>
        <BudgetButton theme={theme} title="Continue to people" disabled={!name.trim() || !value} onPress={() => setStep(1)} />
      </>}
      {step === 1 && <>
        <BudgetCard theme={theme}>
          <Text style={[f.title, { color: theme.textPrimary }]}>Your circle</Text>
          <View style={f.row}><PersonAvatar theme={theme} person={{ tag: profileTallyTag, displayName: profileFullName, avatarUri: profileImage || undefined }} size={44} /><View style={{ flex: 1, gap: 4 }}><Text style={{ color: theme.textPrimary, fontWeight: '600' }}>{profileFullName || profileTallyTag}</Text><BudgetCopy theme={theme}>You · Organiser</BudgetCopy></View></View>
          <View style={f.row}><FeatureIcon theme={theme} name="person-add-outline" /><View style={{ flex: 1 }}><Text style={{ color: theme.textPrimary, fontWeight: '600' }}>Four more people</Text><BudgetCopy theme={theme}>Invite them after creating your circle.</BudgetCopy></View></View>
        </BudgetCard>
        <BudgetCopy theme={theme}>Share your group ID with your people. Each person joins from the Invitations tab after agreeing on the contribution and payout arrangement.</BudgetCopy>
        <BudgetButton theme={theme} title="Review circle" onPress={() => setStep(2)} />
      </>}
      {step === 2 && <>
        <PlanAmountCard theme={theme} label={name.trim()} amount={value} hint={frequency === 'weekly' ? 'Per person · Every week' : 'Per person · Every month'} />
        <BudgetCard theme={theme}><Text style={[f.title, { color: theme.textPrimary }]}>Five people. One shared plan.</Text><BudgetCopy theme={theme}>Target pot: {money(value * 5)}. Planned start: {start}</BudgetCopy><BudgetCopy theme={theme}>Share the group ID after creation. Collections begin once all five members have joined.</BudgetCopy></BudgetCard>
        <BudgetCopy theme={theme}>{trackerCopy}</BudgetCopy>
        {action.error ? <BudgetCopy theme={theme} error>{action.error}</BudgetCopy> : null}
        <BudgetButton theme={theme} title={action.busy ? 'Creating...' : 'Create circle'} disabled={!name.trim() || !value || action.busy} onPress={() => action.run(async () => { const result = await runPlanCommand({ type: 'create-ajo', name, amount: value, frequency, firstDate: '', owner: profileTallyTag, tags: [] }, operation.current); if (!result.createdId) throw new Error('Refresh your Ajos to see the saved group.'); await savePlanSchedule(wallet.userId, 'ajo:' + result.createdId, { kind: 'rhythm', frequency, startDate: start }).catch(() => Alert.alert('Circle created', 'Your circle was created, but its preferred day could not be saved on this device.')); router.dismissTo({ pathname: '/ajo', params: { created: result.createdId } }); })} />
      </>}
      {step > 0 && <BudgetButton theme={theme} secondary title="Previous step" disabled={action.busy} onPress={previous} />}
      <AmountPad theme={theme} title="Contribution per person" accessory={<BudgetSchedule theme={theme} frequency={draftFrequency} start={draftStart} frequencies={['weekly', 'monthly']} onChange={(next, day) => { setDraftFrequency(next); setDraftStart(day); }} />} visible={pad} value={draft} onChange={setDraft} onClose={() => setPad(false)} onDone={() => { setAmount(draft); setFrequency(draftFrequency === 'weekly' ? 'weekly' : 'monthly'); setStart(draftStart); operation.current = operationId(); setPad(false); }} />
    </>}
  </BudgetFrame>;
}

export function AjoDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { budgetWallet: wallet, ajoError, reloadBudgetWallet, profileTallyTag, profileImage } = useAppStore();
  const theme = useThemeTokens();
  const circle = wallet?.circles?.find(c => c.id === id), status = circle?.serverStatus;
  const self = status?.members.find(m => tagKey(m.tallyTag) === tagKey(profileTallyTag));
  const recipient = status?.members.find(m => m.userId === status.currentPayoutRecipientUserId);
  const paid = status?.members.filter(m => m.contributionStatus === 'Paid') || [];
  const [tab, setTab] = useState('Members'), [sheet, setSheet] = useState<'contribution' | 'settings' | null>(null);
  const action = usePlanAction(), operation = useRef(operationId());
  const canRecord = !!status?.isGroupFullyFormed && !!self && self.contributionStatus !== 'Paid';
  return <BudgetFrame title={circle?.name || "Ajo"} backLabel="Ajo Circles" backDisabled={action.busy} theme={theme} backTo="/ajo" action={<Pressable accessibilityRole="button" accessibilityLabel="Ajo settings" onPress={() => setSheet('settings')} style={{ padding: 10 }}><Ionicons name="ellipsis-horizontal" size={22} color={theme.textPrimary} /></Pressable>}>
    {!wallet || ajoError ? <BudgetLoading theme={theme} error={ajoError} retry={reloadBudgetWallet} /> : !circle || !status ? <BudgetCopy theme={theme}>This circle could not be found. Refresh your Ajos.</BudgetCopy> : <>
      <View style={[f.hero, { backgroundColor: theme.accentSoft }]}><PersonAvatar theme={theme} person={{ tag: circle.name, displayName: circle.name }} size={78} /><Text style={[f.amount, { color: theme.textPrimary, fontSize: 23, textAlign: 'center' }]}>{circle.name}</Text><BudgetCopy theme={theme}>Group of {status.memberCount} members</BudgetCopy></View>
      <View style={[f.card, { backgroundColor: theme.surface, borderColor: theme.border }]}><View style={f.between}><Text style={[f.caption, { color: theme.textSecondary }]}>Collection period</Text><Text style={[f.caption, { color: theme.accent, fontWeight: '700' }]}>{status.isGroupFullyFormed ? status.currentPeriod : 'Waiting for members'}</Text></View><View style={f.between}><View style={{ gap: 5 }}><Text style={[f.amount, { color: theme.textPrimary }]}>{money(circle.contribution)}</Text><BudgetCopy theme={theme}>My contribution</BudgetCopy></View>{recipient?.userId === self?.userId && recipient && <Text style={{ backgroundColor: theme.accentSoft, color: theme.accent, padding: 8, borderRadius: 8, fontSize: 11 }}>You are next</Text>}</View><View style={{ height: 1, backgroundColor: theme.border }} /><View style={f.between}><View style={{ gap: 5 }}><BudgetCopy theme={theme}>Target pot</BudgetCopy><Text style={[f.value, { color: theme.textPrimary }]}>{money(circle.contribution * status.maxMembers)}</Text></View><View style={{ alignItems: 'flex-end', gap: 5 }}><BudgetCopy theme={theme}>Contributions</BudgetCopy><Text style={[f.value, { color: theme.accent }]}>{paid.length}/{status.maxMembers} recorded</Text></View></View><FeatureProgress theme={theme} current={paid.length} target={status.maxMembers} label={Math.round(paid.length / Math.max(1, status.maxMembers) * 100) + '% recorded'} /></View>
      <SavedPlanSchedule owner={wallet.userId} id={'ajo:' + circle.id} theme={theme} />
      <View style={[f.row, { gap: 7 }]}>{[
        { title: 'Contributions', icon: 'receipt-outline' as const, onPress: () => setSheet('contribution') },
        { title: 'Members', icon: 'people-outline' as const, onPress: () => setTab('Members') },
        { title: 'History', icon: 'time-outline' as const, onPress: () => setTab('Activity feed') },
        { title: 'Settings', icon: 'settings-outline' as const, onPress: () => setSheet('settings') },
      ].map(item => <Pressable key={item.title} accessibilityRole="button" onPress={item.onPress} style={{ flex: 1, alignItems: 'center', paddingVertical: 12, gap: 7, borderRadius: 15, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface }}><FeatureIcon theme={theme} name={item.icon} size={34} /><Text style={{ color: theme.textPrimary, fontSize: 9.5 }}>{item.title}</Text></Pressable>)}</View>
      <FeatureTabs theme={theme} values={['Members', 'Activity feed']} selected={tab} onChange={setTab} />
      {tab === 'Members' ? status.members.map(member => <View key={member.userId} style={[f.row, { paddingVertical: 7 }]}><PersonAvatar theme={theme} person={{ tag: member.tallyTag, displayName: member.fullName, avatarUri: member.userId === self?.userId ? profileImage || undefined : undefined }} size={40} /><View style={{ flex: 1, gap: 3 }}><Text style={{ color: theme.textPrimary, fontWeight: '600', fontSize: 13 }}>{member.fullName}{member.userId === self?.userId ? ' · You' : ''}</Text><Text style={{ color: theme.textSecondary, fontSize: 10 }}>@{tagKey(member.tallyTag)} · Position {member.payoutPosition}</Text><Text style={{ color: member.contributionStatus === 'Paid' ? theme.success : theme.textSecondary, fontSize: 11 }}>{member.userId === recipient?.userId ? 'Next to collect · ' : ''}{member.contributionStatus}</Text></View><Ionicons name={member.userId === recipient?.userId ? 'ribbon-outline' : member.contributionStatus === 'Paid' ? 'checkmark-circle-outline' : 'remove-circle-outline'} size={20} color={member.contributionStatus === 'Paid' ? theme.success : theme.accent} /></View>) : <>
        <BudgetCopy theme={theme}>Payment records for the current collection period.</BudgetCopy>{!paid.length && <BudgetCopy theme={theme}>No contributions recorded this period.</BudgetCopy>}{paid.map(member => <View key={member.userId} style={[f.row, { paddingVertical: 8 }]}><FeatureIcon theme={theme} name="checkmark-outline" size={36} /><View style={{ flex: 1, gap: 4 }}><Text style={[f.value, { color: theme.textPrimary }]}>{member.fullName}</Text><BudgetCopy theme={theme}>{member.paidAt ? new Date(member.paidAt).toLocaleDateString() : status.currentPeriod}</BudgetCopy></View><Text style={[f.value, { color: theme.textPrimary }]}>{money(circle.contribution)}</Text></View>)}
      </>}
      {action.error ? <BudgetCopy theme={theme} error>{action.error}</BudgetCopy> : null}
      <BudgetButton theme={theme} title={self?.contributionStatus === 'Paid' ? 'Contribution recorded' : 'Record a contribution'} disabled={!canRecord || action.busy} onPress={() => setSheet('contribution')} />
      {!status.isGroupFullyFormed && <BudgetCopy theme={theme}>Contributions open when all {status.maxMembers} members have joined.</BudgetCopy>}
      <BudgetButton theme={theme} secondary title="Refresh status" onPress={reloadBudgetWallet} />
      <PlanningSheet theme={theme} visible={sheet === 'contribution'} title="My contribution" onClose={() => { if (!action.busy) setSheet(null); }}><Text style={[f.amount, { color: theme.textPrimary }]}>{money(circle.contribution)}</Text><BudgetCopy theme={theme}>{trackerCopy}</BudgetCopy><BudgetButton theme={theme} title={action.busy ? 'Saving…' : self?.contributionStatus === 'Paid' ? 'Already recorded' : 'Confirm paid outside TallySpends'} disabled={!canRecord || action.busy} onPress={() => action.run(() => runPlanCommand({ type: 'record-ajo-contribution', id, tag: profileTallyTag, paidOn: today() }, operation.current), () => { operation.current = operationId(); setSheet(null); })} />{action.error ? <BudgetCopy theme={theme} error>{action.error}</BudgetCopy> : null}</PlanningSheet>
      <PlanningSheet theme={theme} visible={sheet === 'settings'} title="Circle details" onClose={() => setSheet(null)}><Text style={[f.title, { color: theme.textPrimary }]}>{circle.name}</Text><BudgetCopy theme={theme}>Group ID {circle.id} · {circle.frequency} · {status.maxMembers} members</BudgetCopy><BudgetButton theme={theme} title="Share group ID" onPress={() => { void Share.share({ message: 'Join ' + circle.name + ' in TallySpends using group ID ' + circle.id + '. Confirm the contribution and payout arrangement with your organiser before joining.' }).catch(() => action.setError('Could not open sharing. Please try again.')); }} /><BudgetCopy theme={theme}>To change the arrangement or leave the group, contact your organiser. These controls are not available in the app yet.</BudgetCopy><FeatureNote theme={theme} title="A shared record">{trackerCopy}</FeatureNote></PlanningSheet>
    </>}
  </BudgetFrame>;
}
