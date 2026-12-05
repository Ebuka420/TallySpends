import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BudgetCard, BudgetCopy, ui } from './BudgetUI';
import { money } from '../src/budget/ledger';
import type { ThemePalette } from '../src/theme';

export function PlanSteps({ theme, step, titles }: { theme: ThemePalette; step: number; titles: string[] }) {
  return <View style={{ gap: 18 }} accessibilityLabel={`Step ${step + 1} of ${titles.length}: ${titles[step]}`}>
    <View style={{ flexDirection: 'row', gap: 6 }}>{titles.map((title, index) => <View key={title} style={{ flex: 1, height: 4, borderRadius: 3, backgroundColor: index <= step ? theme.accent : theme.border }} />)}</View>
    <BudgetCopy theme={theme}>Step {step + 1} of {titles.length}</BudgetCopy>
    <Text accessibilityRole="header" style={[ui.heading, { fontSize: 24, lineHeight: 30, color: theme.textPrimary }]}>{titles[step]}</Text>
  </View>;
}

export function PlanAmountCard({ theme, label, amount, onPress, hint = 'Tap to enter an amount' }: {
  theme: ThemePalette; label: string; amount: number; onPress?: () => void; hint?: string;
}) {
  const content = <BudgetCard theme={theme}>
    <BudgetCopy theme={theme}>{label}</BudgetCopy>
    <Text adjustsFontSizeToFit numberOfLines={1} style={[ui.amount, { color: theme.textPrimary }]}>{money(amount)}</Text>
    {!!hint && <BudgetCopy theme={theme}>{hint}</BudgetCopy>}
  </BudgetCard>;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${money(amount)}. Edit amount`} onPress={onPress}>{content}</Pressable> : content;
}

export function PlanDisclosure({ theme, title, subtitle, children }: { theme: ThemePalette; title: string; subtitle?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <View style={{ borderTopWidth: 1, borderColor: theme.border, gap: open ? 14 : 0 }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={[ui.row, { minHeight: 56, paddingVertical: 12 }]}>
      <View style={{ flex: 1, gap: 4 }}><Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>{title}</Text>{subtitle && <BudgetCopy theme={theme}>{subtitle}</BudgetCopy>}</View>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={theme.textSecondary} />
    </Pressable>
    {open && children}
  </View>;
}

export function PlanQuickActions({ theme, actions }: { theme: ThemePalette; actions: { title: string; icon: React.ComponentProps<typeof Ionicons>['name']; onPress: () => void; disabled?: boolean }[] }) {
  return <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'space-around', paddingVertical: 8 }}>{actions.map(action => <Pressable key={action.title} accessibilityRole="button" accessibilityState={{ disabled: !!action.disabled }} disabled={action.disabled} onPress={action.onPress} style={{ flex: 1, alignItems: 'center', gap: 9, opacity: action.disabled ? .4 : 1 }}>
    <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={action.icon} size={23} color={theme.accent} /></View>
    <Text style={{ color: theme.textPrimary, fontSize: 11, fontWeight: '600', textAlign: 'center' }}>{action.title}</Text>
  </Pressable>)}</View>;
}
