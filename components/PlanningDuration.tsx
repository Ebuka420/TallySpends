import { selectionFeedback } from '../src/feedback/selection';
import { MotionSwap, useMotionReduced } from '../src/motion/Motion';
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { BudgetButton, BudgetCopy, ui } from './BudgetUI';
import { PlanningSheet } from './PlanningUI';
import { money } from '../src/budget/ledger';
import { savingsTotal } from '../src/budget/schedule';
import type { ThemePalette } from '../src/theme';

export default function PlanningDuration({ theme, months, monthlyAmount, onChange }: { theme: ThemePalette; months: number; monthlyAmount: number; onChange: (months: number) => void }) {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState(months);
  return <View style={{ alignItems: 'center', gap: 10 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Savings duration: ${months} months`} onPress={() => { setDraft(months); setOpen(true); }} style={[ui.balancePill, { backgroundColor: theme.surfaceSoft }]}>
      <Ionicons name="flag-outline" size={16} color={theme.accent} /><MotionSwap identity={String(months)}><Text style={{ color: theme.textPrimary }}>{months} {months === 1 ? 'month' : 'months'}</Text></MotionSwap><Ionicons name="chevron-down" size={15} color={theme.textSecondary} />
    </Pressable>
    <BudgetCopy theme={theme}>Total {money(savingsTotal(monthlyAmount, months))}</BudgetCopy>
    <PlanningSheet visible={open} title="Duration:" theme={theme} onClose={() => setOpen(false)}>
      <View style={{ alignItems: 'center', gap: 12, paddingVertical: 12 }}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: theme.textPrimary, fontSize: 34, fontWeight: '700', width: '100%', textAlign: 'center' }}>{money(monthlyAmount)}<Text style={{ color: theme.textSecondary, fontSize: 14 }}> / month</Text></Text>
        <BudgetCopy theme={theme}>Total {money(savingsTotal(monthlyAmount, draft))}</BudgetCopy>
        <View style={{ borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: theme.surfaceSoft }}><Text style={{ color: theme.textPrimary }}>{draft} {draft === 1 ? 'month' : 'months'}</Text></View>
      </View>
      {open && <DurationWheel theme={theme} value={draft} onChange={setDraft} />}
      <View style={{ width: 160, alignSelf: 'center', paddingVertical: 16 }}><BudgetButton pill theme={theme} title="Continue" onPress={() => { onChange(draft); setOpen(false); }} /></View>
    </PlanningSheet>
  </View>;
}

function DurationWheel({ theme, value, onChange }: { theme: ThemePalette; value: number; onChange: (value: number) => void }) {
  const scroll = useRef<ScrollViewInstance>(null), [width, setWidth] = useState(0);
  const reduced = useMotionReduced();
  const itemWidth = 64;
  const lastSelection = useRef(value), interacting = useRef(false);
  const select = (next: number) => { if (lastSelection.current === next) return; lastSelection.current = next; selectionFeedback(); onChange(next); };
  const selectOffset = (offset: number) => { if (interacting.current) select(Math.max(1, Math.min(120, Math.round(offset / itemWidth) + 1))); };
  return <View style={{ gap: 8 }}>
    <View onLayout={event => { const nextWidth = event.nativeEvent.layout.width; if (nextWidth !== width) { setWidth(nextWidth); scroll.current?.scrollTo({ x: (value - 1) * itemWidth, animated: false }); } }} style={{ height: 56, justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ position: 'absolute', width: itemWidth - 6, height: 40, left: (width - itemWidth + 6) / 2, borderWidth: 1.5, borderColor: theme.textPrimary, borderRadius: 22 }} />
      {width > 0 && <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} snapToInterval={itemWidth} decelerationRate="fast" bounces={false}
        onContentSizeChange={() => scroll.current?.scrollTo({ x: (value - 1) * itemWidth, animated: false })}
        contentContainerStyle={{ paddingHorizontal: Math.max(0, (width - itemWidth) / 2) }} scrollEventThrottle={32}
        onScrollBeginDrag={() => { interacting.current = true; }}
        onScroll={event => selectOffset(event.nativeEvent.contentOffset.x)}
        onMomentumScrollEnd={event => { selectOffset(event.nativeEvent.contentOffset.x); interacting.current = false; }}>
        {Array.from({ length: 120 }, (_, index) => index + 1).map(month => <Pressable key={month} accessibilityRole="button" accessibilityLabel={`${month} months`} accessibilityState={{ selected: month === value }} onPress={() => { interacting.current = true; select(month); scroll.current?.scrollTo({ x: (month - 1) * itemWidth, animated: !reduced }); }} style={{ width: itemWidth, height: 56, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: month === value ? theme.textPrimary : theme.textSecondary, opacity: Math.abs(month - value) > 1 ? .45 : 1, fontSize: 20, fontWeight: month === value ? '700' : '400' }}>{month}</Text>
        </Pressable>)}
      </ScrollView>}
    </View>
    <View style={{ height: 15, width: 1, backgroundColor: theme.textPrimary, alignSelf: 'center' }} />
    <Text style={{ color: theme.textSecondary, textAlign: 'center', fontSize: 11 }}>Selected</Text>
  </View>;
}
