import BucketSchedule from './BucketSchedule';
import { MotionSwap } from '../src/motion/Motion';
import { selectionFeedback } from '../src/feedback/selection';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useThemeTokens } from '../src/ThemeExperience';
import { useAppStore } from '../src/store';
import { requireAccountContext } from '../src/accountContext';
import { minor, money, today } from '../src/budget/ledger';
import { operationId } from '../src/budget/repository';
import { bucketPurposes, periodEnd, periodLabels, validateBucketPlan, type BucketDraft, type BucketPeriod, type BucketPlan, type MoneyBucket } from '../src/budget/buckets';
import { bucketIntegrationMessage } from '../src/budget/bucketService';
import { deleteBucketDraft, saveBucketDraft } from '../src/budget/bucketDrafts';
import { useBuckets } from '../src/budget/useBuckets';
import { AmountPad, BudgetButton, BudgetCard, BudgetCopy, BudgetFrame, BudgetLoading, ui } from './BudgetUI';
import { BudgetDate, PlanningSheet, usePlanAction } from './PlanningUI';
import { PlanAmountCard, PlanDisclosure, PlanQuickActions, PlanSteps } from './PlanningFlowUI';
import { FeatureIcon, FeatureProgress, f } from './PlanningFeatureUI';
import { WalletInput } from './WalletScreens';

const displayDate = (day: string) => new Date(day + 'T12:00:00').toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
const asMinor = (value: string) => { try { return minor(value); } catch { return 0; } };
const iconFor = (category: string) => bucketPurposes.find(item => item.category === category)?.icon || 'wallet-outline';
const dateLabel = (plan: BucketPlan) => `${periodLabels[plan.period]} · ${displayDate(plan.startDate)}${plan.endDate ? ' – ' + displayDate(plan.endDate) : ''}`;

export function BucketListScreen() {
  const router = useRouter(), theme = useThemeTokens(), buckets = useBuckets();
  const { created } = useLocalSearchParams<{ created?: string }>();
  const { budgetWallet: legacy, budgetError, reloadBudgetWallet } = useAppStore();
  const active = buckets.snapshot?.buckets.filter(item => item.status === 'active') || [];
  const total = active.reduce((sum, item) => sum + item.availableKobo, 0);
  return <BudgetFrame title="My Budgets" contentKey={created} backLabel="Budget" backTo="/(tabs)/budget" theme={theme}>
    {buckets.loading || buckets.error ? <BudgetLoading theme={theme} error={buckets.error} retry={buckets.reload} /> : <>
      <BudgetCard theme={theme}>
        <Text style={[f.overline, { color: theme.textSecondary }]}>TOTAL BUDGET MONEY</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[ui.amount, { color: theme.textPrimary }]}>{money(total)}</Text>
        <BudgetCopy theme={theme}>{active.length ? 'Available across your spending buckets' : 'No money allocated to buckets yet'}</BudgetCopy>
      </BudgetCard>
      <BudgetButton theme={theme} title="+ Create Budget" onPress={() => router.push('/add-budget')} />
      {!active.length && !buckets.drafts.length && <BudgetCard theme={theme}>
        <FeatureIcon theme={theme} name="wallet-outline" /><Text style={[f.title, { color: theme.textPrimary }]}>Give your spending money a purpose</Text>
        <BudgetCopy theme={theme}>Keep Food, Transport and your other spending in their own buckets. Choose a period that works for each one.</BudgetCopy>
      </BudgetCard>}
      {active.map(bucket => <Pressable key={bucket.id} accessibilityRole="button" accessibilityLabel={`Open ${bucket.name}, ${money(bucket.availableKobo)} remaining`} onPress={() => router.push({ pathname: '/budget-details', params: { id: bucket.id } })}>
        <BudgetCard theme={theme}>
          <View style={f.row}><FeatureIcon theme={theme} name={iconFor(bucket.category)} /><View style={{ flex: 1, gap: 4 }}><Text style={[f.title, { color: theme.textPrimary }]}>{bucket.name}</Text><BudgetCopy theme={theme}>{dateLabel(bucket)}</BudgetCopy></View><Ionicons name="chevron-forward" size={18} color={theme.textSecondary} /></View>
          <Text style={[f.amount, { color: theme.textPrimary }]}>{money(bucket.availableKobo)}<Text style={[f.caption, { color: theme.textSecondary }]}> remaining</Text></Text>
          <FeatureProgress theme={theme} current={bucket.spentKobo} target={bucket.fundedKobo} label={`${money(bucket.spentKobo)} spent`} />
        </BudgetCard>
      </Pressable>)}
      {!!buckets.drafts.length && <Text style={[f.section, { color: theme.textSecondary }]}>UNFUNDED DRAFTS</Text>}
      {[...buckets.drafts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(draft => <Pressable key={draft.id} accessibilityRole="button" accessibilityLabel={`Review ${draft.name} draft`} onPress={() => router.push({ pathname: '/budget-details', params: { id: draft.id } })}>
        <BudgetCard theme={theme}><View style={f.row}><FeatureIcon theme={theme} name={iconFor(draft.category)} /><View style={{ flex: 1, gap: 4 }}><Text style={[f.title, { color: theme.textPrimary }]}>{draft.name}</Text><BudgetCopy theme={theme}>{dateLabel(draft)}</BudgetCopy></View><Ionicons name="chevron-forward" size={18} color={theme.textSecondary} /></View>
          <Text style={[f.value, { color: theme.textPrimary }]}>{money(draft.amountKobo)} planned</Text><BudgetCopy theme={theme}>Unfunded · No money allocated</BudgetCopy>
        </BudgetCard>
      </Pressable>)}
      {!buckets.fundingAvailable && <BudgetCopy theme={theme}>{bucketIntegrationMessage}</BudgetCopy>}
      <BudgetButton theme={theme} secondary title="Refresh budgets" onPress={buckets.reload} />
    </>}
    <PlanDisclosure theme={theme} title="Existing spending limits" subtitle="Your earlier monthly plans">
      <BudgetCopy theme={theme}>These are tracking limits, not funded buckets. They remain unchanged and are not included in Total Budget Money.</BudgetCopy>
      {budgetError || !legacy?.backend ? <BudgetLoading theme={theme} error={budgetError} retry={reloadBudgetWallet} /> : legacy.budgets.length ? legacy.budgets.map(item => <BudgetCard theme={theme} key={item.id}>
        <Text style={[f.title, { color: theme.textPrimary }]}>{item.name}</Text><BudgetCopy theme={theme}>{money(item.allocatedAmount)} monthly limit · {money(item.spentAmount)} tracked spending</BudgetCopy>
      </BudgetCard>) : <BudgetCopy theme={theme}>No previous monthly limits.</BudgetCopy>}
    </PlanDisclosure>
  </BudgetFrame>;
}

export function CreateBucketScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>(), state = useBuckets(), theme = useThemeTokens();
  const draft = state.drafts.find(item => item.id === id);
  if (state.loading || state.error || !state.owner) return <BudgetFrame title="Create Budget" backTo="/budgetspending" theme={theme}><BudgetLoading theme={theme} error={state.error} retry={state.reload} /></BudgetFrame>;
  if (id && !draft) return <BudgetFrame title="Budget draft" backTo="/budgetspending" theme={theme}><BudgetCopy theme={theme}>This draft is no longer available.</BudgetCopy></BudgetFrame>;
  return <BucketCreationFlow key={state.owner + ':' + (id || 'new')} owner={state.owner} initial={draft} />;
}

export function BucketCreationFlow({ owner, initial }: { owner: string; initial?: BucketDraft }) {
  const theme = useThemeTokens(), router = useRouter(), action = usePlanAction();
  const { budgetWallet: wallet } = useAppStore();
  const id = useRef(initial?.id || operationId());
  const [step, setStep] = useState(0), [purpose, setPurpose] = useState(initial ? bucketPurposes.find(item => item.category === initial.category)?.name || 'Custom' : '');
  const [name, setName] = useState(initial?.name || ''), [period, setPeriod] = useState<BucketPeriod>(initial?.period || 'once');
  const [start, setStart] = useState(initial?.startDate || today()), [customEnd, setCustomEnd] = useState(initial?.endDate || '');
  const [amount, setAmount] = useState(initial ? (initial.amountKobo / 100).toFixed(2) : ''), [source, setSource] = useState<'wallet' | null>(initial?.source || null);
  const [pad, setPad] = useState(false), [padAmount, setPadAmount] = useState('');
  const [padSchedule, setPadSchedule] = useState({ period, start, end: customEnd });
  let padDatesValid = true;
  try { periodEnd(padSchedule.period, padSchedule.start, padSchedule.end); } catch { padDatesValid = false; }
  const selected = bucketPurposes.find(item => item.name === purpose), title = purpose === 'Custom' ? name.trim() : purpose;
  let end = '', dateError = '';
  try { end = periodEnd(period, start, customEnd); } catch (error) { dateError = error instanceof Error ? error.message : 'Check your dates.'; }
  const amountKobo = asMinor(amount);
  const plan: BucketPlan = { name: title, category: selected?.category || 'Other', period, startDate: start, endDate: end, amountKobo, source: 'wallet' };
  const balance = wallet?.userId === owner && !wallet.planningErrors?.balance ? wallet.openingBalance : null;
  const advance = (next: number) => { selectionFeedback(); setStep(next); };
  const previous = () => step ? advance(step - 1) : router.dismissTo('/budgetspending');
  const save = () => action.run(async () => {
    requireAccountContext(owner); validateBucketPlan(plan);
    if (!source) throw new Error('Choose a funding source.');
    await saveBucketDraft(owner, id.current, plan);
    requireAccountContext(owner);
    router.dismissTo({ pathname: '/budgetspending', params: { created: id.current } });
  });
  return <BudgetFrame title={initial ? 'Edit Budget Draft' : 'Create Budget'} backLabel="My budgets" backTo="/budgetspending" theme={theme} onBack={previous} backDisabled={action.busy}>
    <PlanSteps theme={theme} step={step} titles={['What is this budget for?', 'Set an amount', 'Choose a funding source', 'Review your budget']} />
    <MotionSwap identity={String(step)}><View style={{ gap: 16 }}>
    {step === 0 && <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{bucketPurposes.map(item => <Pressable key={item.name} accessibilityRole="button" accessibilityLabel={item.name} accessibilityState={{ selected: purpose === item.name }} onPress={() => { if (purpose !== item.name) selectionFeedback(); setPurpose(item.name); }} style={{ width: '48%', minHeight: 90, padding: 16, gap: 10, borderRadius: 18, borderWidth: 1, borderColor: purpose === item.name ? theme.accent : theme.border, backgroundColor: purpose === item.name ? theme.accentSoft : theme.surface }}><Ionicons name={item.icon} size={23} color={theme.accent} /><Text style={[f.value, { color: theme.textPrimary }]}>{item.name}</Text></Pressable>)}</View>
      {purpose === 'Custom' && <WalletInput theme={theme} label="Budget name" value={name} onChange={setName} maxLength={48} />}
      <BudgetButton theme={theme} title="Continue" disabled={!selected || !title} onPress={() => advance(1)} />
    </>}
    {step === 1 && <>
      <BudgetCopy theme={theme}>{title}{balance == null ? '' : ' · ' + money(balance) + ' reported wallet balance'}</BudgetCopy>
      <PlanAmountCard theme={theme} label={title} amount={amountKobo} onPress={() => { setPadAmount(amount); setPadSchedule({ period, start, end: customEnd }); setPad(true); }} />
      <BudgetCard theme={theme}><BucketSchedule theme={theme} period={period} start={start} end={customEnd} onChange={(next, day, until) => { setPeriod(next); setStart(day); setCustomEnd(until); }} /></BudgetCard>
      <BudgetButton theme={theme} title="Choose funding source" disabled={!amountKobo || !!dateError} onPress={() => advance(2)} />
    </>}
    {step === 2 && <>
      <Pressable accessibilityRole="button" accessibilityLabel="TallySpends wallet" accessibilityState={{ selected: source === 'wallet' }} onPress={() => { if (!source) selectionFeedback(); setSource('wallet'); }}>
        <BudgetCard theme={theme}><View style={f.row}><FeatureIcon theme={theme} name="wallet-outline" /><View style={{ flex: 1, gap: 4 }}><Text style={[f.title, { color: theme.textPrimary }]}>TallySpends wallet</Text><BudgetCopy theme={theme}>{balance == null ? 'Balance unavailable' : money(balance) + ' reported balance'}</BudgetCopy></View><Ionicons name={source === 'wallet' ? 'checkmark-circle' : 'ellipse-outline'} color={theme.accent} size={24} /></View></BudgetCard>
      </Pressable>
      <BudgetCopy theme={theme}>Linked bank accounts currently provide balance information only. They cannot fund a bucket directly.</BudgetCopy>
      <BudgetCopy theme={theme}>{bucketIntegrationMessage}</BudgetCopy>
      <BudgetButton theme={theme} title="Review budget" disabled={!source} onPress={() => advance(3)} />
    </>}
    {step === 3 && <>
      <PlanAmountCard theme={theme} label={title} amount={amountKobo} hint="Planned allocation · Not yet funded" />
      <BudgetCard theme={theme}><BudgetCopy theme={theme}>{dateLabel(plan)}</BudgetCopy><BudgetCopy theme={theme}>From your TallySpends wallet</BudgetCopy><BudgetCopy theme={theme}>{bucketIntegrationMessage}</BudgetCopy></BudgetCard>
      {action.error && <BudgetCopy theme={theme} error>{action.error}</BudgetCopy>}
      <BudgetButton theme={theme} title={action.busy ? 'Saving draft…' : initial ? 'Save draft changes' : 'Save unfunded draft'} disabled={action.busy} onPress={save} />
      <BudgetButton theme={theme} title="Create & fund · Unavailable" secondary disabled onPress={() => {}} />
    </>}
    </View></MotionSwap>
    {step > 0 && <BudgetButton theme={theme} secondary title="Previous step" disabled={action.busy} onPress={previous} />}
    <AmountPad theme={theme} visible={pad} title={'Allocate to ' + title} value={padAmount} onChange={setPadAmount} doneDisabled={!padDatesValid} accessory={<BucketSchedule theme={theme} period={padSchedule.period} start={padSchedule.start} end={padSchedule.end} onChange={(period, start, end) => setPadSchedule({ period, start, end })} />} onClose={() => setPad(false)} onDone={() => { setAmount(padAmount); setPeriod(padSchedule.period); setStart(padSchedule.start); setCustomEnd(padSchedule.end); setPad(false); }} />
  </BudgetFrame>;
}

type BucketAction = 'Pay' | 'Add' | 'Move' | 'Release';
export function BucketDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), theme = useThemeTokens(), router = useRouter(), state = useBuckets();
  const action = usePlanAction(), [panel, setPanel] = useState<BucketAction | null>(null);
  const bucket = state.snapshot?.buckets.find(item => item.id === id), draft = state.drafts.find(item => item.id === id), item = bucket || draft;
  const entries = state.snapshot?.entries.filter(entry => entry.bucketId === id).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)) || [];
  const remove = () => Alert.alert('Delete this draft?', 'No wallet money will be moved.', [{ text: 'Keep draft', style: 'cancel' }, { text: 'Delete draft', style: 'destructive', onPress: () => { void action.run(async () => { await deleteBucketDraft(state.owner!, id); requireAccountContext(state.owner); router.dismissTo('/budgetspending'); }); } }]);
  return <BudgetFrame title={item?.name || 'Budget'} backLabel="My budgets" backTo="/budgetspending" theme={theme} backDisabled={action.busy}>
    {state.loading || state.error ? <BudgetLoading theme={theme} error={state.error} retry={state.reload} /> : !item ? <BudgetCopy theme={theme}>This budget is no longer available. Your previous monthly limits are listed under Existing spending limits.</BudgetCopy> : <>
      <BudgetCard theme={theme}><FeatureIcon theme={theme} name={iconFor(item.category)} /><BudgetCopy theme={theme}>{bucket ? 'Available to spend' : 'Unfunded draft'}</BudgetCopy>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[ui.amount, { color: theme.textPrimary }]}>{bucket ? money(bucket.availableKobo) : money(item.amountKobo)}</Text>
        <BudgetCopy theme={theme}>{bucket ? dateLabel(bucket) : 'Planned amount · No money allocated'}</BudgetCopy>
        {bucket && <FeatureProgress theme={theme} current={bucket.spentKobo} target={bucket.fundedKobo} label={`${money(bucket.spentKobo)} spent`} />}
      </BudgetCard>
      <PlanQuickActions theme={theme} actions={([
        { title: 'Pay', icon: 'arrow-up-outline' }, { title: 'Add', icon: 'add-outline' }, { title: 'Move', icon: 'swap-horizontal-outline' }, { title: 'Release', icon: 'arrow-down-outline' },
      ] as const).map(item => ({ ...item, onPress: () => setPanel(item.title) }))} />
      {draft && <>
        <BudgetCopy theme={theme}>{dateLabel(draft)} · TallySpends wallet</BudgetCopy><BudgetCopy theme={theme}>{bucketIntegrationMessage}</BudgetCopy>
        <BudgetButton theme={theme} title="Edit draft" onPress={() => router.push({ pathname: '/add-budget', params: { id: draft.id } })} />
        <BudgetButton theme={theme} secondary title="Delete draft" disabled={action.busy} onPress={remove} />
      </>}
      {action.error && <BudgetCopy theme={theme} error>{action.error}</BudgetCopy>}
      <Text style={[f.title, { color: theme.textPrimary }]}>Activity</Text>
      {!entries.length && <BudgetCopy theme={theme}>{draft ? 'Activity will appear after this budget is funded.' : 'Payments, additions, moves and releases will appear here.'}</BudgetCopy>}
      {entries.map(entry => <BudgetCard theme={theme} key={entry.id}><View style={f.between}><View style={{ flex: 1, gap: 5 }}><Text style={[f.value, { color: theme.textPrimary }]}>{entry.description}</Text><BudgetCopy theme={theme}>{entry.kind.replace('-', ' ')} · {displayDate(entry.occurredAt.slice(0, 10))}</BudgetCopy></View><Text style={[f.value, { color: theme.textPrimary }]}>{['fund', 'move-in', 'refund'].includes(entry.kind) ? '+' : '−'}{money(entry.amountKobo)}</Text></View></BudgetCard>)}
      {panel && <BucketActionSheet key={panel} action={panel} bucket={bucket} name={item.name} destinations={state.snapshot?.buckets || []} onClose={() => setPanel(null)} />}
    </>}
  </BudgetFrame>;
}

export function BucketActionSheet({ action, bucket, name, destinations, onClose }: { action: BucketAction; bucket?: MoneyBucket; name: string; destinations: MoneyBucket[]; onClose: () => void }) {
  const theme = useThemeTokens();
  const [amount, setAmount] = useState(''), [pad, setPad] = useState(false), [padAmount, setPadAmount] = useState(''), [destination, setDestination] = useState('');
  const available = destinations.filter(item => item.id !== bucket?.id && item.status === 'active');
  const copy = { Pay: 'Spend directly from this budget. A completed payment will reduce this bucket once.', Add: 'Add wallet money to this budget.', Move: 'Move money to another budget without spending it.', Release: 'Return money to your available wallet balance. No savings withdrawal restrictions.' };
  return <>
    <PlanningSheet visible={!pad} title={action + ' · ' + name} theme={theme} onClose={onClose}>
      <BudgetCopy theme={theme}>{copy[action]}</BudgetCopy>
      {!bucket && <BudgetCopy theme={theme}>This is an unfunded draft. Fund it before making payments, moves or releases.</BudgetCopy>}
      {action === 'Pay' && <BudgetCard theme={theme}><Text style={[f.title, { color: theme.textPrimary }]}>Pay a person or bank account</Text><BudgetCopy theme={theme}>Recipient selection and payment confirmation will be available when bucket payments are connected.</BudgetCopy></BudgetCard>}
      {action === 'Add' && <BudgetCopy theme={theme}>From · TallySpends wallet</BudgetCopy>}
      {action === 'Release' && <BudgetCopy theme={theme}>To · TallySpends wallet</BudgetCopy>}
      {action === 'Move' && (available.length ? available.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: destination === item.id }} onPress={() => setDestination(item.id)}><BudgetCard theme={theme}><View style={f.between}><Text style={[f.value, { color: theme.textPrimary }]}>{item.name}</Text><Ionicons name={destination === item.id ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={theme.accent} /></View><BudgetCopy theme={theme}>{money(item.availableKobo)} available</BudgetCopy></BudgetCard></Pressable>) : <BudgetCopy theme={theme}>You need another funded budget to move money into.</BudgetCopy>)}
      <PlanAmountCard theme={theme} label="Amount" amount={asMinor(amount)} onPress={() => { setPadAmount(amount); setPad(true); }} />
      {bucket && <BudgetCopy theme={theme}>{money(bucket.availableKobo)} available in {bucket.name}</BudgetCopy>}
      <BudgetCopy theme={theme}>Budget money movement is not connected yet. No money will be moved.</BudgetCopy>
      <BudgetButton theme={theme} title={action + ' · Unavailable'} disabled onPress={() => {}} />
      <BudgetButton theme={theme} secondary title="Close" onPress={onClose} />
    </PlanningSheet>
    <AmountPad theme={theme} visible={pad} title={action + ' · ' + name} value={padAmount} available={bucket && action !== 'Add' ? bucket.availableKobo : undefined} onChange={setPadAmount} onClose={() => setPad(false)} onDone={() => { setAmount(padAmount); setPad(false); }} />
  </>;
}
