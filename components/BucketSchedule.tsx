import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { bucketPeriods, periodLabels, periodEnd, type BucketPeriod } from '../src/budget/buckets';
import { selectionFeedback } from '../src/feedback/selection';
import { MotionSwap } from '../src/motion/Motion';
import type { ThemePalette } from '../src/theme';
import { BudgetCopy, ui } from './BudgetUI';
import { BudgetDate, PlanningSheet } from './PlanningUI';

export default function BucketSchedule({ theme, period, start, end, onChange }: {
  theme: ThemePalette; period: BucketPeriod; start: string; end: string;
  onChange: (period: BucketPeriod, start: string, end: string) => void;
}) {
  const [open, setOpen] = useState(false);
  let dateError = '';
  try { periodEnd(period, start, end); } catch (error) { dateError = error instanceof Error ? error.message : 'Check your dates.'; }
  return <View style={{ gap: 16, width: '100%' }}>
    <Pressable accessibilityRole="button" accessibilityLabel="Choose budget frequency" accessibilityState={{ expanded: open }} onPress={() => setOpen(true)}
      style={[ui.balancePill, { alignSelf: 'center', borderRadius: 999, backgroundColor: theme.surfaceSoft }]}>
      <Ionicons name="repeat-outline" size={18} color={theme.accent} />
      <MotionSwap identity={period}><Text style={{ color: theme.textPrimary, fontWeight: '600' }}>{periodLabels[period]}</Text></MotionSwap>
      <Ionicons name="chevron-down" size={16} color={theme.textSecondary} />
    </Pressable>
    <BudgetDate theme={theme} label="Starts" value={start} onChange={value => onChange(period, value, end)} />
    {(period === 'once' && end) || period === 'custom' ? <>
      <BudgetDate theme={theme} label="Ends" value={end || start} onChange={value => onChange(period, start, value)} />
      {period === 'once' && <Pressable accessibilityRole="button" onPress={() => onChange(period, start, '')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: theme.accent }}>Remove end date</Text></Pressable>}
    </> : period === 'once' ? <Pressable accessibilityRole="button" onPress={() => { selectionFeedback(); onChange(period, start, start); }} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: theme.accent, fontWeight: '700' }}>+ Add an end date (optional)</Text></Pressable> : null}
    <BudgetCopy theme={theme}>Dates guide transaction matching. Money never expires or resets automatically.</BudgetCopy>
    {!!dateError && <BudgetCopy theme={theme} error>{dateError}</BudgetCopy>}
    <PlanningSheet visible={open} title="Budget frequency" theme={theme} onClose={() => setOpen(false)}>
      {bucketPeriods.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: value === period }} onPress={() => {
        if (value !== period) selectionFeedback();
        onChange(value, start, value === 'once' ? '' : value === 'custom' ? end || start : end); setOpen(false);
      }} style={[ui.row, { minHeight: 56, paddingHorizontal: 12, borderRadius: 28, backgroundColor: value === period ? theme.accentSoft : 'transparent' }]}>
        <Text style={{ flex: 1, color: theme.textPrimary, fontSize: 16 }}>{periodLabels[value]}</Text>
        <Ionicons name={value === period ? 'radio-button-on' : 'radio-button-off'} size={22} color={theme.accent} />
      </Pressable>)}
    </PlanningSheet>
  </View>;
}
