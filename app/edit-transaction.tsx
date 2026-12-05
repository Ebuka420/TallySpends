import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BudgetButton, BudgetCopy, BudgetFrame, BudgetLoading } from '../components/BudgetUI';
import { WalletInput } from '../components/WalletScreens';
import { useAppStore } from '../src/store';
import { canEditManualTransaction, manualCategories, manualMethods, ManualSaveError } from '../src/transactions/manual';
import { localDate, validDate, type Transaction } from '../src/budget/ledger';
export default function EditTransactionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useAppStore();
  const record = store.transactions.find(item => item.id === id);
  if (!record) return <BudgetFrame title="Edit record" theme={store.theme}><BudgetLoading theme={store.theme} error={store.transactionFeedError || 'Refresh history to load this record.'} retry={() => store.refreshTransactions(true)} /></BudgetFrame>;
  if (!canEditManualTransaction(record)) return <BudgetFrame title="Transaction" theme={store.theme}><BudgetCopy theme={store.theme}>Imported records and wallet ledger entries cannot be edited here.</BudgetCopy></BudgetFrame>;
  return <EditForm key={record.id} record={record} />;
}
function EditForm({ record }: { record: Transaction }) {
  const { theme, updateTransaction } = useAppStore(), router = useRouter();
  const [type, setType] = useState<'Income' | 'Expense'>(record.type === 'income' ? 'Income' : 'Expense');
  const [amount, setAmount] = useState(String(record.amount));
  const [description, setDescription] = useState(String(record.memo || ''));
  const originalDay = localDate(new Date(record.date));
  const [date, setDate] = useState(originalDay);
  const [category, setCategory] = useState(manualCategories.findIndex(c => c === record.category || c === 'Other' && record.category === 'Others') + 1);
  const [method, setMethod] = useState(manualMethods.findIndex(m => m.toLowerCase() === String(record.method).toLowerCase()) + 1);
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState('');
  const lock = useRef(false), disabled = busy || uncertain;
  const choices = (labels: readonly string[], selected: number, choose: (id: number) => void) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{labels.map((label, i) => <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked: selected === i + 1, disabled }} disabled={disabled} onPress={() => choose(i + 1)} style={{ padding: 12, borderRadius: 12, backgroundColor: selected === i + 1 ? theme.accentSoft : theme.surface }}><Text style={{ color: theme.textPrimary }}>{label}</Text></Pressable>)}</View>;
  const save = async () => {
    if (lock.current || uncertain) return;
    lock.current = true; setBusy(true); setError('');
    try {
      if (!/^\d+(\.\d{1,2})?$/.test(amount) || !validDate(date)) throw new Error('Check the amount and date (YYYY-MM-DD).');
      await updateTransaction(record.id, { amount: Number(amount), transactionType: type, description, categoryId: category, paymentMethodId: method, date: date === originalDay ? record.date : new Date(`${date}T12:00:00`).toISOString(), isRecurring: record.isRecurring === true });
      router.replace({ pathname: '/transaction-details', params: { id: record.id } });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save this change.'); if (failure instanceof ManualSaveError && failure.uncertain) setUncertain(true); }
    finally { lock.current = false; setBusy(false); }
  };
  return <BudgetFrame title="Edit record" theme={theme}>
    <BudgetCopy theme={theme}>Changes update your tracker. They do not move wallet money.</BudgetCopy>
    {choices(['Expense', 'Income'], type === 'Expense' ? 1 : 2, value => setType(value === 1 ? 'Expense' : 'Income'))}
    <WalletInput theme={theme} label="Amount (NGN)" value={amount} onChange={setAmount} numeric editable={!disabled} />
    <WalletInput theme={theme} label="Description" value={description} onChange={setDescription} maxLength={200} editable={!disabled} />
    <WalletInput theme={theme} label="Date (YYYY-MM-DD)" value={date} onChange={setDate} maxLength={10} editable={!disabled} />
    <BudgetCopy theme={theme}>Category</BudgetCopy>{choices(manualCategories, category, setCategory)}
    <BudgetCopy theme={theme}>Payment method</BudgetCopy>{choices(manualMethods, method, setMethod)}
    {!!error && <BudgetCopy theme={theme} error>{error}</BudgetCopy>}
    <BudgetButton theme={theme} title={busy ? 'Saving…' : 'Save changes'} disabled={disabled || !category || !method} onPress={() => void save()} />
    <BudgetButton theme={theme} title="View history" secondary onPress={() => router.replace('/transaction-history')} />
  </BudgetFrame>;
}
