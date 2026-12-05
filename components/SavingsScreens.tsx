import PlanningDuration from './PlanningDuration';
import { savePlanSchedule } from '../src/budget/scheduleStorage';
import { savingsTotal, savingsEndDate } from '../src/budget/schedule';
import SavedPlanSchedule from './SavedPlanSchedule';
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BudgetFrame, BudgetCard, BudgetCopy, BudgetButton, BudgetLoading, AmountPad, ui } from './BudgetUI';
import { PlanAmountCard, PlanDisclosure, PlanQuickActions } from './PlanningFlowUI';
import { PlanningSheet, usePlanAction } from './PlanningUI';
import { FeatureAction, FeatureIcon, FeatureNote, FeatureProgress, FeatureTabs, f } from './PlanningFeatureUI';
import { PersonAvatar } from './BudgetPeople';
import { useAppStore } from '../src/store';
import { useThemeTokens } from '../src/ThemeExperience';
import { minor, money, today } from '../src/budget/ledger';
import { operationId, runPlanCommand } from '../src/budget/repository';
import type { ThemePalette } from '../src/theme';

const trackerCopy = 'Savings goals track contributions you record. They do not lock, hold or transfer wallet money.';

function JointSavingsIntro({ theme }: { theme: ThemePalette }) {
  const router = useRouter();
  const { profileFullName, profileTallyTag, profileImage } = useAppStore();
  return <>
    <View style={[f.card, { backgroundColor: theme.accentSoft, borderColor: theme.border, padding: 24 }]}>
      <View style={f.row}><PersonAvatar theme={theme} person={{ tag: profileTallyTag, displayName: profileFullName, avatarUri: profileImage || undefined }} size={54} /><View style={{ marginLeft: -17, borderWidth: 3, borderColor: theme.accentSoft, borderRadius: 30 }}><FeatureIcon theme={theme} name="person-add-outline" size={50} /></View></View>
      <Text style={[f.amount, { color: theme.textPrimary, fontSize: 25 }]}>A shared goal.{'\n'}Something to build together.</Text>
      <BudgetCopy theme={theme}>A dedicated place for shared goals, your people and each contribution.</BudgetCopy>
      <View style={{ alignSelf: 'flex-start', borderRadius: 20, backgroundColor: theme.surface, paddingHorizontal: 12, paddingVertical: 7 }}><Text style={{ color: theme.accent, fontSize: 11, fontWeight: '700' }}>Coming soon</Text></View>
    </View>
    <Text style={[f.section, { color: theme.textPrimary }]}>Joint goals</Text>
    <View style={[f.card, { backgroundColor: theme.surface, borderColor: theme.border }]}><FeatureIcon theme={theme} name="people-outline" /><Text style={[f.title, { color: theme.textPrimary }]}>Your shared plans belong here</Text><BudgetCopy theme={theme}>Joint goal creation, invitations and contributions are not available yet. Personal savings goals are ready to use.</BudgetCopy><BudgetButton theme={theme} title="Create a personal goal" onPress={() => router.push({ pathname: '/savings-lock', params: { mode: 'personal' } })} /></View>
    <FeatureNote theme={theme} title="Plan with your people">Shared goals will show each member and their progress here when joint savings becomes available.</FeatureNote>
  </>;
}

export function SavingsList({ kind }: { kind: 'personal' | 'joint' }) {
  const router = useRouter();
  const { budgetWallet: wallet, savingsError, reloadBudgetWallet } = useAppStore();
  const theme = useThemeTokens();
  const { created } = useLocalSearchParams<{ created?: string }>();
  const [filterState, setFilterState] = useState({ created, tab: 'Active' });
  const filter = filterState.created === created ? filterState.tab : 'Active';
  const setFilter = (tab: string) => setFilterState({ created, tab });
  const plans = (wallet?.savings || []).filter(plan => plan.kind === 'personal' && plan.status !== 'archived').sort((a, b) => Number(b.id === created) - Number(a.id === created));
  const saved = plans.reduce((sum, plan) => sum + plan.saved, 0), target = plans.reduce((sum, plan) => sum + plan.target, 0);
  const create = () => router.push({ pathname: '/savings-lock', params: { mode: 'personal' } });
  return <BudgetFrame title="Savings" contentKey={created} backLabel="Budget" theme={theme} backTo="/(tabs)/budget" action={kind === 'personal' ? <FeatureAction theme={theme} title="Add" onPress={create} /> : undefined}>
    <FeatureTabs theme={theme} values={['My savings', 'Joint savings']} selected={kind === 'personal' ? 'My savings' : 'Joint savings'} onChange={value => router.replace(value === 'My savings' ? '/savingsprogress' : '/joint-savings')} />
    {kind === 'joint' ? <JointSavingsIntro theme={theme} /> : !wallet || savingsError ? <BudgetLoading theme={theme} error={savingsError} retry={reloadBudgetWallet} /> : <>
      <View style={[f.card, { backgroundColor: theme.surface, borderColor: theme.border, padding: 22 }]}>
        <View style={f.between}><View style={{ gap: 10, flex: 1 }}><Text style={[f.overline, { color: theme.textSecondary }]}>TOTAL RECORDED SAVINGS</Text><Text style={[f.amount, { color: theme.textPrimary }]}>{money(saved)}</Text></View><FeatureIcon theme={theme} name="wallet-outline" /></View>
        <BudgetCopy theme={theme}>of {money(target)} across {plans.length} {plans.length === 1 ? 'goal' : 'goals'}</BudgetCopy>
        <FeatureProgress theme={theme} current={saved} target={target} label={(target ? Math.round(saved / target * 100) : 0) + '% of your goals recorded'} />
      </View>

      <View style={f.between}><Text style={[f.overline, { color: theme.textSecondary }]}>MY GOALS</Text><Pressable accessibilityRole="button" onPress={() => router.push('/joint-savings')} style={{ paddingVertical: 9 }}><Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>Joint savings</Text></Pressable></View>
      <FeatureTabs theme={theme} values={['Active', 'Completed']} selected={filter} onChange={setFilter} />
      {!plans.some(plan => plan.status === filter.toLowerCase()) && <BudgetCard theme={theme}><Text style={[f.title, { color: theme.textPrimary }]}>No {filter.toLowerCase()} goals yet</Text><BudgetCopy theme={theme}>{filter === 'Active' ? 'Start with one thing you want to save towards.' : 'Your completed goals will appear here.'}</BudgetCopy>{filter === 'Active' && <BudgetButton theme={theme} title="Create a savings goal" onPress={create} />}</BudgetCard>}
      {plans.filter(plan => plan.status === filter.toLowerCase()).map(plan => <Pressable key={plan.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/savings-details', params: { id: plan.id } })}>
        <BudgetCard theme={theme}>
          <View style={f.between}><Text style={[f.title, { color: theme.textPrimary, flex: 1 }]}>{plan.name}</Text><Ionicons name="chevron-forward" color={theme.accent} size={18} /></View>
          <BudgetCopy theme={theme}>{money(plan.saved)} of {money(plan.target)}</BudgetCopy>
          <FeatureProgress theme={theme} current={plan.saved} target={plan.target} label={(plan.target ? Math.round(plan.saved / plan.target * 100) : 0) + '% recorded'} />
        </BudgetCard>
      </Pressable>)}
      <PlanDisclosure theme={theme} title="About savings" subtitle="Your progress, recorded"><BudgetCopy theme={theme}>{trackerCopy}</BudgetCopy></PlanDisclosure>
      <BudgetButton theme={theme} secondary title="Refresh goals" onPress={reloadBudgetWallet} />
    </>}
  </BudgetFrame>;
}

export function CreateSavingsScreen() {
  const { mode } = useLocalSearchParams<{ mode: string }>(), router = useRouter();
  const { budgetWallet: wallet, savingsError, reloadBudgetWallet, profileTallyTag } = useAppStore();
  const theme = useThemeTokens();
  const [name, setName] = useState(''), [target, setTarget] = useState(''), [draft, setDraft] = useState(''), [pad, setPad] = useState(false), [review, setReview] = useState(false);
  const [months, setMonths] = useState(6), [draftMonths, setDraftMonths] = useState(6);
  const action = usePlanAction(), operation = useRef(operationId());
  let monthlyAmount = 0; try { monthlyAmount = minor(target); } catch {}
  let amount = 0; try { amount = savingsTotal(monthlyAmount, months); } catch {}
  const previous = () => review ? setReview(false) : router.dismissTo(mode === 'joint' ? '/joint-savings' : '/savingsprogress');
  return <BudgetFrame title={mode === 'joint' ? 'Joint savings' : review ? 'Review savings goal' : 'New savings goal'} backLabel="My savings" theme={theme} onBack={previous} backDisabled={action.busy}>
    {mode === 'joint' ? <JointSavingsIntro theme={theme} /> : !wallet || savingsError ? <BudgetLoading theme={theme} error={savingsError} retry={reloadBudgetWallet} /> : <>
      <Text style={[ui.heading, { color: theme.textPrimary, fontSize: 24 }]}>{review ? 'A plan worth keeping.' : 'Give your next goal a name.'}</Text>
      {review ? <PlanAmountCard theme={theme} label={name.trim()} amount={amount} hint={money(monthlyAmount) + ' per month for ' + months + ' months'} /> : <>
        <BudgetCopy theme={theme}>What are you saving for?</BudgetCopy>
        <TextInput accessibilityLabel="Savings goal name" placeholder="e.g. A new laptop" placeholderTextColor={theme.textSecondary} maxLength={50} value={name} onChangeText={value => { setName(value); operation.current = operationId(); }} style={[f.input, { color: theme.textPrimary, borderColor: theme.border, backgroundColor: theme.surface }]} />
        <PlanAmountCard theme={theme} label="Monthly savings" amount={monthlyAmount} onPress={() => { setDraft(target); setDraftMonths(months); setPad(true); }} />
        <PlanningDuration theme={theme} months={months} monthlyAmount={monthlyAmount} onChange={setMonths} />
        <BudgetCard theme={theme}><Text style={[f.title, { color: theme.textPrimary }]}>One step at a time</Text><BudgetCopy theme={theme}>Target {money(amount)} by {savingsEndDate(today(), months)}. Create your goal, then record contributions as you save. Your duration is saved on this device.</BudgetCopy></BudgetCard>
      </>}
      <BudgetCopy theme={theme}>{trackerCopy}</BudgetCopy>
      {action.error ? <BudgetCopy theme={theme} error>{action.error}</BudgetCopy> : null}
      <BudgetButton theme={theme} title={action.busy ? 'Creating...' : review ? 'Create savings goal' : 'Review goal'} disabled={!name.trim() || !amount || action.busy} onPress={() => !review ? setReview(true) : action.run(async () => { const result = await runPlanCommand({ type: 'create-savings', name, kind: 'personal', target: amount, initial: 0, unlockDate: '', owner: profileTallyTag, tags: [] }, operation.current); if (!result.createdId) throw new Error('Refresh your goals to see the saved record.'); await savePlanSchedule(wallet.userId, 'savings:' + result.createdId, { kind: 'savings', months, monthlyAmount, startDate: today() }).catch(() => Alert.alert('Goal created', 'Your goal was created, but its duration could not be saved on this device.')); router.dismissTo({ pathname: '/savingsprogress', params: { created: result.createdId } }); })} />
      {review && <BudgetButton theme={theme} secondary title="Edit details" disabled={action.busy} onPress={() => setReview(false)} />}
      <AmountPad theme={theme} title="Set savings goal" amountSuffix=" / month" accessory={<PlanningDuration theme={theme} months={draftMonths} monthlyAmount={(() => { try { return minor(draft); } catch { return 0; } })()} onChange={setDraftMonths} />} visible={pad} value={draft} onChange={setDraft} onClose={() => setPad(false)} onDone={() => { setTarget(draft); setMonths(draftMonths); operation.current = operationId(); setPad(false); }} />
    </>}
  </BudgetFrame>;
}

export function SavingsDetails({ kind = 'personal' }: { kind?: 'personal' | 'joint' }) {
  const { id } = useLocalSearchParams<{ id: string }>(), router = useRouter();
  const { budgetWallet: wallet, savingsError, reloadBudgetWallet } = useAppStore();
  const theme = useThemeTokens();
  const plan = wallet?.savings?.find(p => p.id === id && p.kind === kind);
  const [amount, setAmount] = useState(''), [draft, setDraft] = useState(''), [pad, setPad] = useState(false), [contribution, setContribution] = useState(false);
  const action = usePlanAction(), operation = useRef(operationId());
  let value = 0; try { value = minor(amount); } catch {}
  const remove = () => Alert.alert('Delete savings goal?', 'This removes the tracker. No wallet money is moved.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => action.run(() => runPlanCommand({ type: 'archive-savings', id }, operationId()), () => router.replace('/savingsprogress')) }]);
  return <BudgetFrame title={kind === 'joint' ? 'Joint savings' : plan?.name || 'Savings goal'} backLabel="My savings" backDisabled={action.busy} theme={theme} backTo={kind === 'joint' ? '/joint-savings' : '/savingsprogress'}>
    {kind === 'joint' ? <JointSavingsIntro theme={theme} /> : !wallet || savingsError ? <BudgetLoading theme={theme} error={savingsError} retry={reloadBudgetWallet} /> : !plan ? <BudgetCopy theme={theme}>This goal could not be found.</BudgetCopy> : <>
      <View style={[f.card, { backgroundColor: theme.surface, borderColor: theme.border }]}><Text style={[f.overline, { color: theme.textSecondary }]}>RECORDED SAVINGS</Text><Text style={[f.amount, { color: theme.textPrimary }]}>{money(plan.saved)}</Text><BudgetCopy theme={theme}>Target {money(plan.target)}</BudgetCopy><FeatureProgress theme={theme} current={plan.saved} target={plan.target} label={money(Math.max(0, plan.target - plan.saved)) + ' to reach your goal'} /></View>
      <SavedPlanSchedule owner={wallet.userId} id={'savings:' + plan.id} theme={theme} />
      <PlanQuickActions theme={theme} actions={[{ title: 'Record contribution', icon: 'add-outline', disabled: action.busy, onPress: () => { setAmount(''); setContribution(true); action.setError(''); operation.current = operationId(); } }]} />
      <PlanDisclosure theme={theme} title="About this goal"><BudgetCopy theme={theme}>{trackerCopy}</BudgetCopy></PlanDisclosure>
      <PlanDisclosure theme={theme} title="Goal options">
        <BudgetButton theme={theme} secondary title="Refresh goal" onPress={reloadBudgetWallet} />
        <Pressable accessibilityRole="button" disabled={action.busy} onPress={remove} style={[f.row, { justifyContent: 'center', padding: 14 }]}><Ionicons name="trash-outline" size={17} color={theme.danger} /><Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600' }}>Delete goal</Text></Pressable>
      </PlanDisclosure>
      {!contribution && action.error ? <BudgetCopy theme={theme} error>{action.error}</BudgetCopy> : null}
      <PlanningSheet theme={theme} title="Record a contribution" visible={contribution} onClose={() => { if (!action.busy) setContribution(false); }}>
        <PlanAmountCard theme={theme} label="Contribution amount" amount={value} onPress={action.busy ? undefined : () => { setDraft(amount); setPad(true); }} />
        <BudgetCopy theme={theme}>{trackerCopy}</BudgetCopy>
        {action.error ? <BudgetCopy theme={theme} error>{action.error}</BudgetCopy> : null}
        <BudgetButton theme={theme} title={action.busy ? 'Saving...' : 'Confirm recorded contribution'} disabled={!value || action.busy} onPress={() => action.run(() => runPlanCommand({ type: 'save', id, amount: value }, operation.current), () => { setAmount(''); setContribution(false); operation.current = operationId(); })} />
        <AmountPad theme={theme} title="Recorded contribution" visible={pad} value={draft} onChange={setDraft} onClose={() => setPad(false)} onDone={() => { setAmount(draft); operation.current = operationId(); setPad(false); }} />
      </PlanningSheet>
    </>}
  </BudgetFrame>;
}
