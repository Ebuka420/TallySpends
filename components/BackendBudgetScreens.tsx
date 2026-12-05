import { savePlanSchedule } from '../src/budget/scheduleStorage';
import { frequencyNames, type PlanFrequency } from '../src/budget/schedule';
import SavedPlanSchedule from './SavedPlanSchedule';
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BudgetFrame, BudgetCard, BudgetCopy, BudgetButton, BudgetLoading, AmountPad, ui } from './BudgetUI';
import { BudgetSchedule, PlanningSheet, usePlanAction } from './PlanningUI';
import { FeatureAction, FeatureIcon, FeatureProgress, f } from './PlanningFeatureUI';
import { PlanAmountCard, PlanDisclosure, PlanQuickActions, PlanSteps } from './PlanningFlowUI';
import { useAppStore } from '../src/store';
import { useThemeTokens } from '../src/ThemeExperience';
import { localDate, minor, money, today } from '../src/budget/ledger';
import { operationId, runBudgetCommand } from '../src/budget/repository';
import { manualCategories } from '../src/transactions/manual';

const purpose = (category: string) => ({ 'Food & Dining': 'Food', 'Bills & Utilities': 'Bills' }[category] || category);
const asMinor = (value: string) => { try { return minor(value); } catch { return 0; } };
function categoryIcon(category: string): React.ComponentProps<typeof Ionicons>['name'] {
  if (/food|dining/i.test(category)) return 'restaurant-outline';
  if (/transport/i.test(category)) return 'car-outline';
  if (/shopping/i.test(category)) return 'bag-handle-outline';
  if (/bill|utilit/i.test(category)) return 'receipt-outline';
  if (/entertain/i.test(category)) return 'film-outline';
  return 'wallet-outline';
}

export function BudgetListScreen() {
  const router = useRouter();
  const { budgetWallet: wallet, budgetError, reloadBudgetWallet } = useAppStore();
  const theme = useThemeTokens(), summary = wallet?.backend;
  return <BudgetFrame title="My Budget" backLabel="Budget" theme={theme} backTo="/(tabs)/budget" action={<FeatureAction theme={theme} title="Add" onPress={() => router.push('/add-budget')} />}>
    {!wallet || budgetError || !summary ? <BudgetLoading theme={theme} error={budgetError} retry={reloadBudgetWallet} /> : <>
      <BudgetCard theme={theme}>
        <Text style={[f.overline, { color: theme.textSecondary }]}>REMAINING IN YOUR MONTHLY PLAN</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={[ui.amount, { color: summary.remaining < 0 ? theme.danger : theme.textPrimary }]}>{money(summary.remaining)}</Text>
        <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
        <View style={f.between}>{[{ label: 'Planned', amount: summary.totalAmount }, { label: 'Spent this month', amount: summary.totalSpent }].map(item => <View key={item.label} style={{ flex: 1, gap: 4 }}><BudgetCopy theme={theme}>{item.label}</BudgetCopy><Text style={[f.value, { color: theme.textPrimary }]}>{money(item.amount)}</Text></View>)}</View>
      </BudgetCard>
      <BudgetCopy theme={theme}>{summary.period} · Monthly spending limits</BudgetCopy>
      <View style={f.between}><Text style={[f.title, { color: theme.textPrimary }]}>Your budgets</Text><BudgetCopy theme={theme}>{wallet.budgets.length} categories</BudgetCopy></View>
      {!wallet.budgets.length && <BudgetCard theme={theme}><FeatureIcon theme={theme} name="wallet-outline" /><Text style={[f.title, { color: theme.textPrimary }]}>Give your spending a purpose</Text><BudgetCopy theme={theme}>Start with a category, choose an amount, then review your plan.</BudgetCopy><BudgetButton theme={theme} title="Create your first budget" onPress={() => router.push('/add-budget')} /></BudgetCard>}
      {wallet.budgets.map(budget => <Pressable key={budget.id} accessibilityRole="button" accessibilityLabel={'Open ' + budget.name} onPress={() => router.push({ pathname: '/budget-details', params: { id: budget.id } })}>
        <BudgetCard theme={theme}>
          <View style={f.row}><FeatureIcon theme={theme} name={categoryIcon(budget.category)} /><View style={{ flex: 1, gap: 3 }}><Text style={[f.title, { color: theme.textPrimary }]}>{purpose(budget.name)}</Text><BudgetCopy theme={theme}>{budget.category}</BudgetCopy></View><Ionicons name="chevron-forward" size={18} color={theme.textSecondary} /></View>
          <Text style={{ color: theme.textSecondary, fontSize: 12 }}><Text style={[f.amount, { color: budget.remainingAmount < 0 ? theme.danger : theme.textPrimary }]}>{money(budget.remainingAmount)}</Text> remaining</Text>
          <FeatureProgress theme={theme} current={budget.spentAmount} target={budget.allocatedAmount} />
          <View style={[f.between, { flexWrap: 'wrap' }]}><BudgetCopy theme={theme}>{money(budget.allocatedAmount)} limit</BudgetCopy><BudgetCopy theme={theme}>{money(budget.spentAmount)} spent</BudgetCopy></View>
        </BudgetCard>
      </Pressable>)}
      <PlanDisclosure theme={theme} title="About your budgets" subtitle="Plan your spending, follow your progress">
        <BudgetCopy theme={theme}>Each category has a monthly spending limit. Expenses update its remaining amount. Budget limits do not hold or move wallet money.</BudgetCopy>
        <BudgetButton theme={theme} secondary title="View spending insights" onPress={() => router.push('/insightssum')} />
      </PlanDisclosure>
      <BudgetButton theme={theme} secondary title="Refresh budgets" onPress={reloadBudgetWallet} />
    </>}
  </BudgetFrame>;
}

export function CreateBudgetScreen() {
  const router = useRouter();
  const { budgetWallet: wallet, budgetError, reloadBudgetWallet } = useAppStore();
  const theme = useThemeTokens();
  const [step, setStep] = useState(0), [category, setCategory] = useState<string>(manualCategories[0]);
  const [amount, setAmount] = useState(''), [total, setTotal] = useState('');
  const [pad, setPad] = useState<'limit' | 'total' | null>(null), [draft, setDraft] = useState('');
  const [frequency, setFrequency] = useState<PlanFrequency>('monthly'), [start, setStart] = useState(today());
  const [draftFrequency, setDraftFrequency] = useState<PlanFrequency>('monthly'), [draftStart, setDraftStart] = useState(today());
  const action = usePlanAction(), operation = useRef(operationId());
  const limit = asMinor(amount), totalAmount = asMinor(total), newMonth = !wallet?.backend?.budgetId;
  const existing = wallet?.budgets.find(budget => budget.category === category);
  const valid = limit > 0 && (!newMonth || totalAmount >= limit);
  const previous = () => step ? setStep(step - 1) : router.dismissTo('/budgetspending');
  const openPad = (field: 'limit' | 'total') => { setDraft(field === 'total' ? total : amount); setDraftFrequency(frequency); setDraftStart(start); setPad(field); };
  const save = () => action.run(async () => {
    const next = await runBudgetCommand({ type: 'allocate', totalAmount: newMonth ? totalAmount : undefined, allocations: [{ name: category, category, amount: limit, startDate: today(), frequency: 'monthly' }] }, operation.current);
    const created = next.budgets.find(budget => budget.category === category);
    if (!created) throw new Error('Saved, but this category was not returned. Refresh your budgets before trying again.');
    await savePlanSchedule(wallet!.userId, 'budget:' + created.id, { kind: 'rhythm', frequency, startDate: start }).catch(() => Alert.alert('Budget saved', 'Your budget was saved, but its planning rhythm could not be saved on this device.'));
    router.dismissTo('/budgetspending');
  });
  return <BudgetFrame title="Create Budget" backLabel="My budgets" theme={theme} backTo="/budgetspending" onBack={previous} backDisabled={action.busy}>
    {!wallet || budgetError ? <BudgetLoading theme={theme} error={budgetError} retry={reloadBudgetWallet} /> : <>
      <PlanSteps theme={theme} step={step} titles={['Choose a purpose', 'Set an amount', 'Review your budget']} />
      {step === 0 && <>
        <BudgetCopy theme={theme}>Choose a purpose. Make it yours.</BudgetCopy>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{manualCategories.map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: category === value }} onPress={() => { setCategory(value); operation.current = operationId(); }} style={{ width: '48%', minHeight: 72, padding: 20, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: category === value ? theme.accent : theme.border, backgroundColor: category === value ? theme.accentSoft : theme.surface }}><Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '700' }}>{purpose(value)}</Text></Pressable>)}</View>
        <BudgetButton theme={theme} title="Continue" onPress={() => setStep(1)} />
      </>}
      {step === 1 && <>
        <BudgetCopy theme={theme}>{purpose(category)} · {wallet.backend?.period}</BudgetCopy>
        {newMonth && <PlanAmountCard theme={theme} label="Overall monthly budget" amount={totalAmount} onPress={() => openPad('total')} />}
        <PlanAmountCard theme={theme} label={purpose(category) + ' limit'} amount={limit} onPress={() => openPad('limit')} />
        <BudgetCard theme={theme}>
          <BudgetSchedule theme={theme} frequency={frequency} start={start} onChange={(next, day) => { setFrequency(next); setStart(day); }} />
          <BudgetCopy theme={theme}>Your planning rhythm is saved on this device. The spending limit still applies to the current calendar month.</BudgetCopy>
        </BudgetCard>
        {newMonth && totalAmount > 0 && limit > totalAmount && <BudgetCopy theme={theme} error>The category limit must fit within your monthly total.</BudgetCopy>}
        <BudgetButton theme={theme} title="Review budget" disabled={!valid} onPress={() => setStep(2)} />
      </>}
      {step === 2 && <>
        <PlanAmountCard theme={theme} label={category} amount={limit} hint={wallet.backend?.period + ' · Monthly spending limit'} />
        <BudgetCard theme={theme}>
          <Text style={[f.title, { color: theme.textPrimary }]}>Your monthly plan</Text>
          <BudgetCopy theme={theme}>{frequencyNames[frequency]} planning rhythm - starts {start}</BudgetCopy>
          <BudgetCopy theme={theme}>{money(newMonth ? totalAmount : wallet.backend?.totalAmount || 0)} overall monthly budget</BudgetCopy>
          <BudgetCopy theme={theme}>{existing ? 'This replaces the existing ' + money(existing.allocatedAmount) + ' category limit.' : 'This category will be added to your monthly plan.'}</BudgetCopy>
          <BudgetCopy theme={theme}>No wallet money is reserved or transferred.{newMonth ? ' The monthly total cannot be changed after creation yet.' : ''}</BudgetCopy>
        </BudgetCard>
        {action.error && <BudgetCopy theme={theme} error>{action.error}</BudgetCopy>}
        <BudgetButton theme={theme} disabled={!valid || action.busy} title={action.busy ? 'Saving...' : existing ? 'Update budget' : 'Create budget'} onPress={save} />
      </>}
      {step > 0 && <BudgetButton theme={theme} secondary title="Previous step" disabled={action.busy} onPress={previous} />}
      <AmountPad theme={theme} title={pad === 'total' ? 'Monthly budget' : 'Plan for ' + purpose(category)} visible={pad !== null} value={draft} onChange={setDraft} onClose={() => setPad(null)} accessory={pad === 'limit' ? <BudgetSchedule theme={theme} frequency={draftFrequency} start={draftStart} onChange={(next, day) => { setDraftFrequency(next); setDraftStart(day); }} /> : undefined} onDone={() => { if (pad === 'total') setTotal(draft); else { setAmount(draft); setFrequency(draftFrequency); setStart(draftStart); } operation.current = operationId(); setPad(null); }} />
    </>}
  </BudgetFrame>;
}

export function BudgetDetailsScreen() {
  const router = useRouter(), { id } = useLocalSearchParams<{ id: string }>();
  const { budgetWallet: wallet, budgetError, reloadBudgetWallet, transactions, transactionFeedError, transactionFeedState } = useAppStore();
  const theme = useThemeTokens(), budget = wallet?.budgets.find(item => item.id === id);
  const action = usePlanAction(), operation = useRef(operationId());
  const [sheet, setSheet] = useState<'add' | 'release' | 'limit' | null>(null);
  const [amount, setAmount] = useState(''), [pad, setPad] = useState(false), [draft, setDraft] = useState('');
  const value = asMinor(amount);
  const nextLimit = budget ? sheet === 'add' ? budget.allocatedAmount + value : sheet === 'release' ? budget.allocatedAmount - value : value : 0;
  const valid = value > 0 && !!budget && (sheet !== 'release' || value <= Math.max(0, budget.remainingAmount));
  const title = sheet === 'add' ? 'Increase limit' : sheet === 'release' ? 'Reduce limit' : 'Set category limit';
  const openSheet = (next: 'add' | 'release' | 'limit') => { setAmount(next === 'limit' && budget ? String(budget.allocatedAmount / 100) : ''); action.setError(''); operation.current = operationId(); setSheet(next); };
  const entries = budget ? transactions.filter(item => item.type === 'expense' && (item.category === budget.category || budget.category === 'Other' && item.category === 'Others') && Number.isFinite(Date.parse(item.date)) && localDate(new Date(item.date)).slice(0, 7) === wallet?.backend?.period).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)) : [];
  return <BudgetFrame theme={theme} title={budget ? purpose(budget.name) : 'Budget details'} backLabel="My budgets" backTo="/budgetspending" backDisabled={action.busy}>
    {!wallet || budgetError ? <BudgetLoading theme={theme} error={budgetError} retry={reloadBudgetWallet} /> : !budget ? <BudgetCopy theme={theme}>This month's category budget could not be found.</BudgetCopy> : <>
      <BudgetCard theme={theme}>
        <Text style={[f.overline, { color: theme.textSecondary }]}>REMAINING TO SPEND</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={[ui.amount, { color: budget.remainingAmount < 0 ? theme.danger : theme.textPrimary }]}>{money(budget.remainingAmount)}</Text>
        <BudgetCopy theme={theme}>{money(budget.allocatedAmount)} limit · {money(budget.spentAmount)} spent</BudgetCopy>
        <FeatureProgress theme={theme} current={budget.spentAmount} target={budget.allocatedAmount} />
        <BudgetCopy theme={theme}>{budget.startDate} → {budget.endDate}</BudgetCopy>
      </BudgetCard>
      <SavedPlanSchedule owner={wallet.userId} id={'budget:' + budget.id} theme={theme} />
      <PlanQuickActions theme={theme} actions={[
        { title: 'Record expense', icon: 'arrow-up-outline', onPress: () => router.push({ pathname: '/manual-transaction', params: { category: budget.category } }) },
        { title: 'Increase', icon: 'add-outline', onPress: () => openSheet('add') },
        { title: 'Set limit', icon: 'options-outline', onPress: () => openSheet('limit') },
        { title: 'Reduce', icon: 'arrow-down-outline', onPress: () => openSheet('release'), disabled: budget.remainingAmount <= 0 },
      ]} />
      <View style={[f.between, { marginTop: 12 }]}><Text style={[f.title, { color: theme.textPrimary }]}>Activity</Text><Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/manual-transaction', params: { category: budget.category } })} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: theme.accent, fontSize: 12 }}>Record expense</Text></Pressable></View>
      <PlanDisclosure theme={theme} title="View activity" subtitle="Category expenses this month">
        {transactionFeedError ? <BudgetCopy theme={theme} error>{transactionFeedError}</BudgetCopy> : transactionFeedState !== 'ready' && !entries.length ? <BudgetCopy theme={theme}>Transaction history is loading. Open your full history to refresh.</BudgetCopy> : !entries.length ? <BudgetCopy theme={theme}>No expenses in this category this month.</BudgetCopy> : entries.slice(0, 8).map(item => <Pressable accessibilityRole="button" key={item.id} onPress={() => router.push({ pathname: '/transaction-details', params: { id: item.id } })} style={[f.between, { paddingVertical: 10 }]}><View style={{ flex: 1, gap: 4 }}><Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>{item.title}</Text><BudgetCopy theme={theme}>{new Date(item.date).toLocaleDateString('en-NG')}</BudgetCopy></View><Text style={{ color: theme.textPrimary, fontWeight: '600' }}>{money(Math.round(item.amount * 100))}</Text></Pressable>)}
        <BudgetButton theme={theme} secondary title="Full transaction history" onPress={() => router.push('/transaction-history')} />
      </PlanDisclosure>
      <PlanDisclosure theme={theme} title="About this budget"><BudgetCopy theme={theme}>These actions change the spending limit for {budget.category}. They do not add, release or transfer wallet money.</BudgetCopy></PlanDisclosure>
      <BudgetButton theme={theme} secondary title="Refresh budget" onPress={reloadBudgetWallet} />
      <PlanningSheet theme={theme} visible={sheet !== null} title={title} onClose={() => { if (!action.busy) setSheet(null); }}>
        <BudgetCopy theme={theme}>{money(budget.remainingAmount)} remaining in {purpose(budget.name)}</BudgetCopy>
        <PlanAmountCard theme={theme} label={sheet === 'limit' ? 'New limit' : 'Amount'} amount={value} onPress={action.busy ? undefined : () => { setDraft(amount); setPad(true); }} />
        {value > 0 && <BudgetCopy theme={theme}>New category limit: {money(nextLimit)}</BudgetCopy>}
        <BudgetCopy theme={theme}>This changes your plan. Your wallet balance stays the same.</BudgetCopy>
        {action.error && <BudgetCopy theme={theme} error>{action.error}</BudgetCopy>}
        <BudgetButton theme={theme} title={action.busy ? 'Saving...' : title} disabled={!valid || action.busy} onPress={() => action.run(() => runBudgetCommand(sheet === 'add' || sheet === 'release' ? { type: sheet, budgetId: budget.id, amount: value } : { type: 'allocate', allocations: [{ name: budget.name, category: budget.category, amount: nextLimit, startDate: budget.startDate, frequency: 'monthly' }] }, operation.current), () => { setSheet(null); setAmount(''); })} />
      <AmountPad theme={theme} title={title} visible={pad} value={draft} onChange={setDraft} available={sheet === 'release' ? Math.max(0, budget.remainingAmount) : undefined} limitLabel="Remaining" onClose={() => setPad(false)} onDone={() => { setAmount(draft); operation.current = operationId(); setPad(false); }} />
      </PlanningSheet>
    </>}
  </BudgetFrame>;
}
