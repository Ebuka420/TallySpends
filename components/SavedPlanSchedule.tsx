import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { usePlanSchedule } from '../src/budget/usePlanSchedule';
import { frequencyNames, savingsEndDate } from '../src/budget/schedule';
import { money } from '../src/budget/ledger';
import { BudgetCopy } from './BudgetUI';
import type { ThemePalette } from '../src/theme';

export default function SavedPlanSchedule({ owner, id, theme }: { owner?: string; id: string; theme: ThemePalette }) {
  const { value, error } = usePlanSchedule(owner, id);
  if (error) return <BudgetCopy theme={theme} error>{error}</BudgetCopy>;
  if (!value) return null;
  return <View style={{ gap: 8, padding: 16, borderRadius: 18, backgroundColor: theme.accentSoft }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Ionicons name={value.kind === 'savings' ? 'flag-outline' : 'time-outline'} size={18} color={theme.accent} /><Text style={{ color: theme.textPrimary, fontWeight: '600' }}>{value.kind === 'savings' ? `${value.months} months to your goal` : frequencyNames[value.frequency]}</Text></View>
    <BudgetCopy theme={theme}>{value.kind === 'savings' ? `${money(value.monthlyAmount)} per month · Planned completion ${savingsEndDate(value.startDate, value.months)}` : `Planned start: ${value.startDate}`}</BudgetCopy>
    <BudgetCopy theme={theme}>Planning preference saved on this device. No automatic payments.</BudgetCopy>
  </View>;
}
