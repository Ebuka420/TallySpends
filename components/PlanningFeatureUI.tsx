import PlanningTabs from './PlanningTabs';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { ThemePalette } from '../src/theme';
type Icon = React.ComponentProps<typeof Ionicons>['name'];
export function FeatureIcon({ theme, name, size = 42 }: { theme: ThemePalette; name: Icon; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size * .32, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={name} size={size * .46} color={theme.accent} /></View>;
}
export function FeatureAction({ theme, title, onPress }: { theme: ThemePalette; title: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={[f.row, { minHeight: 42, borderWidth: 1.5, borderColor: theme.accent, borderRadius: 12, paddingHorizontal: 12 }]}><Ionicons name="add" size={19} color={theme.accent} /><Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>{title}</Text></Pressable>;
}
export function FeatureTabs({ theme, values, selected, onChange }: { theme: ThemePalette; values: string[]; selected: string; onChange: (value: string) => void }) {
  return <PlanningTabs theme={theme} values={values} selected={selected} onChange={onChange} />;
}
export function FeatureProgress({ theme, current, target, label }: { theme: ThemePalette; current: number; target: number; label?: string }) {
  const percent = target > 0 ? Math.max(0, Math.min(100, Math.round(current / target * 100))) : 0;
  return <View style={{ gap: 7 }}><View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: percent }} style={[f.track, { backgroundColor: theme.accentSoft }]}><View style={{ height: '100%', width: `${percent}%`, backgroundColor: theme.accent, borderRadius: 8 }} /></View>{label && <Text style={[f.caption, { color: theme.textSecondary }]}>{label}</Text>}</View>;
}
export function FeatureRing({ theme, current, target, label = 'Members' }: { theme: ThemePalette; current: number; target: number; label?: string }) {
  const progress = target > 0 ? Math.max(0, Math.min(1, current / target)) : 0;
  return <View accessibilityLabel={`${current} of ${target} ${label}`} style={{ width: 64, alignItems: 'center', gap: 2 }}><View style={{ width: 56, height: 56, justifyContent: 'center', alignItems: 'center' }}><Svg width={56} height={56} style={StyleSheet.absoluteFill}><Circle cx={28} cy={28} r={24} stroke={theme.accentSoft} strokeWidth={4} fill="none" /><Circle cx={28} cy={28} r={24} stroke={theme.accent} strokeWidth={4} fill="none" strokeDasharray={`${Math.PI * 48}`} strokeDashoffset={Math.PI * 48 * (1 - progress)} rotation={-90} origin="28,28" strokeLinecap="round" /></Svg><Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '800' }}>{current}/{target}</Text></View><Text style={{ color: theme.textSecondary, fontSize: 10 }}>{label}</Text></View>;
}
export function FeatureNote({ theme, title, children }: { theme: ThemePalette; title: string; children: React.ReactNode }) {
  return <View style={[f.note, { backgroundColor: theme.accentSoft }]}><FeatureIcon theme={theme} name="shield-checkmark-outline" /><View style={{ flex: 1, gap: 4 }}><Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>{title}</Text><Text style={[f.caption, { color: theme.textSecondary }]}>{children}</Text></View></View>;
}
export const f = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 }, between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  card: { borderRadius: 20, borderWidth: 1, padding: 18, gap: 16 }, title: { fontSize: 16, fontWeight: '700', letterSpacing: -.3 }, section: { fontSize: 13, fontWeight: '700', marginTop: 6 },
  overline: { fontSize: 10, fontWeight: '700', letterSpacing: 1 }, amount: { fontSize: 28, fontWeight: '800', letterSpacing: -.7 }, value: { fontSize: 15, fontWeight: '700' }, caption: { fontSize: 11.5, lineHeight: 17 },
  tabs: { flexDirection: 'row', padding: 4, borderRadius: 999, borderWidth: 1 }, tab: { flex: 1, minHeight: 44, justifyContent: 'center', borderRadius: 999, paddingVertical: 10, paddingHorizontal: 6 }, track: { height: 6, borderRadius: 8, overflow: 'hidden' },
  note: { flexDirection: 'row', gap: 12, padding: 16, borderRadius: 18, alignItems: 'center' }, hero: { alignItems: 'center', gap: 10, paddingVertical: 18, paddingHorizontal: 16, borderRadius: 24 },
  input: { minHeight: 54, borderWidth: 1, borderRadius: 15, paddingHorizontal: 15, fontSize: 16 },
});
