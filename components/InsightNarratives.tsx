import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import type { FinancialInsight } from '../src/insights/intelligence';
import type { ThemePalette } from '../src/theme';

/** Quiet text sections sit alongside the existing summary, heatmap and category cards. */
export function InsightNarratives({ title, items, empty, theme, focusedId, onLayout, children }: {
  title: string; items: FinancialInsight[]; empty?: string; theme: ThemePalette;
  focusedId?: string; onLayout?: (event: LayoutChangeEvent) => void; children?: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const visible = showAll || items.some((item, index) => item.id === focusedId && index >= 3) ? items : items.slice(0, 3);
  return <View onLayout={onLayout} style={styles.section}>
    <Text accessibilityRole="header" style={[styles.heading, { color: theme.textPrimary }]}>{title}</Text>
    {!items.length && empty && <Text style={[styles.body, { color: theme.textSecondary }]}>{empty}</Text>}
    {visible.map((item, index) => {
      const focused = item.id === focusedId;
      const open = expanded === item.id;
      return <View key={item.id} style={[styles.item, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }, focused && { backgroundColor: theme.accentSoft, paddingHorizontal: 12, borderRadius: 12 }]}>
        {title !== item.title && <Text style={[styles.title, { color: theme.textPrimary }]}>{item.title}</Text>}
        {item.kind !== 'observation' && <Text style={[styles.label, { color: theme.accent }]}>{item.kind === 'estimate' ? 'Estimate · if this pace continues' : 'An option to consider'}</Text>}
        <Text style={[styles.body, { color: theme.textSecondary }]}>{item.text}</Text>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${open ? 'Hide' : 'Show'} the basis for ${item.title}`} onPress={() => setExpanded(open ? null : item.id)} style={styles.evidenceButton}>
          <Text style={[styles.evidenceLabel, { color: theme.accent }]}>Based on your data</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={12} color={theme.accent} />
        </Pressable>
        {open && <Text style={[styles.evidence, { color: theme.textSecondary }]}>{item.evidence.join('\n')}</Text>}
      </View>;
    })}
    {items.length > 3 && <Pressable accessibilityRole="button" onPress={() => setShowAll(value => !value)} style={styles.evidenceButton}>
      <Text style={[styles.evidenceLabel, { color: theme.accent }]}>{showAll ? 'Show fewer' : `View all ${items.length}`}</Text>
    </Pressable>}
    {children}
  </View>;
}
const styles = StyleSheet.create({
  section: { marginTop: 22, marginBottom: 2 },
  heading: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  item: { paddingVertical: 12 },
  title: { fontSize: 14, fontWeight: '600', marginBottom: 6 },
  body: { fontSize: 13, lineHeight: 21 },
  label: { fontSize: 11, fontWeight: '600', marginBottom: 4 },
  evidenceButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  evidenceLabel: { fontSize: 11, fontWeight: '600' },
  evidence: { fontSize: 11, lineHeight: 18, paddingBottom: 4 },
});
