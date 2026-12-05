import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useId, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { MotionPressable, MotionReveal, useMotionReduced } from '../src/motion/Motion';
import { PersonAvatar } from './BudgetPeople';
import { money } from '../src/budget/ledger';
import type { PlanningPreview } from '../src/budget/mainPreview';
import type { ThemePalette } from '../src/theme';

const sections = {
  budget: { title: 'Budgets', icon: 'pie-chart-outline', noun: 'budget' },
  savings: { title: 'Savings', icon: 'wallet-outline', noun: 'goal' },
  ajo: { title: 'Ajo Circles', icon: 'people-outline', noun: 'circle' },
} as const;

export default function PlanningPreviewCard({ preview, theme, onPress, focused, index }: { preview: PlanningPreview; theme: ThemePalette; onPress: () => void; focused: boolean; index: number }) {
  const meta = sections[preview.section];
  const [width, setWidth] = useState(0);
  const gradientId = useId();
  const loading = preview.state === 'loading';
  return <MotionReveal delay={index * 45}>
    <MotionPressable accessibilityRole="button" accessibilityLabel={`Open ${meta.title}. ${loading ? 'Loading' : preview.title}${preview.amount !== undefined ? '. ' + money(preview.amount) + ' ' + preview.amountLabel : ''}${preview.members?.length ? '. ' + (preview.membersLabel || 'Members') + ': ' + preview.members.map(member => member.displayName || '@' + member.tag).join(', ') : ''}`} accessibilityState={{ busy: loading }} onPress={onPress}
      onLayout={event => setWidth(event.nativeEvent.layout.width)} style={[s.card, { minHeight: Math.max(236, width / 1.8), backgroundColor: theme.hero, borderColor: theme.heroEnd, shadowColor: theme.shadow }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}><Svg width="100%" height="100%"><Defs><LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={theme.hero} /><Stop offset="1" stopColor={theme.heroEnd} /></LinearGradient></Defs><Rect width="100%" height="100%" fill={`url(#${gradientId})`} /></Svg></View>
      <View style={s.header}><View style={s.section}><Ionicons name={meta.icon} size={21} color={theme.onHero} /><Text style={[s.sectionTitle, { color: theme.onHero }]}>{meta.title}</Text></View>{preview.count > 0 && <Text style={[s.caption, { color: theme.heroMuted }]}>{preview.count} {meta.noun}{preview.count === 1 ? '' : 's'}</Text>}</View>
      {loading ? <View accessible={false} style={{ gap: 12, paddingVertical: 14 }}>
        {[{ width: '52%' as const, height: 16 }, { width: '70%' as const, height: 34 }, { width: '40%' as const, height: 10 }].map((size, i) => <View key={i} style={[size, { backgroundColor: theme.onHero, opacity: .12, borderRadius: 7 }]} />)}
      </View> : <View style={{ gap: 7 }}>
        <Text numberOfLines={preview.state === 'ready' ? 1 : 3} style={[s.title, { color: theme.onHero }]}>{preview.title}</Text>
        {preview.amount !== undefined ? <>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5} style={[s.amount, { color: theme.onHero }]}>{money(preview.amount)}</Text>
          <Text style={[s.caption, { color: theme.heroMuted }]}>{preview.amountLabel}</Text>
        </> : null}
        <Text style={[s.caption, { color: theme.heroMuted }]}>{preview.target === undefined ? preview.detail : preview.section === 'budget' ? `${money(preview.target)} planned` : `Target ${money(preview.target)}`}</Text>
      </View>}
      <View style={s.footer}>
        <View style={{ flex: 1, gap: 9 }}>
          {!!preview.members?.length && <View style={s.members}>{preview.members.slice(0, 4).map((member, i) => <View key={member.tag + i} style={{ marginLeft: i ? -9 : 0, borderRadius: 20, borderWidth: 2, borderColor: theme.heroEnd }}><PersonAvatar person={member} theme={theme} size={32} /></View>)}{preview.members.length > 4 && <Text style={[s.caption, { color: theme.heroMuted, marginLeft: 6 }]}>+{preview.members.length - 4}</Text>}</View>}
          {!!preview.members?.length && !!preview.membersLabel && <Text style={[s.caption, { color: theme.heroMuted }]}>{preview.membersLabel}</Text>}
          {preview.progress !== undefined && <>
            <View accessibilityRole="progressbar" accessibilityLabel={preview.progressLabel} accessibilityValue={{ min: 0, max: 100, now: Math.round(preview.progress * 100) }} style={[s.track, { backgroundColor: theme.heroEnd }]}><View style={{ width: `${preview.progress * 100}%`, height: 3, borderRadius: 3, backgroundColor: theme.onHero, opacity: .75 }} /></View>
            <Text style={[s.caption, { color: theme.heroMuted }]}>{preview.progressLabel}</Text>
          </>}
          {preview.state === 'empty' && <Text style={[s.caption, { color: theme.onHero, fontWeight: '600' }]}>Explore {meta.title.toLowerCase()}</Text>}
        </View>
        <View style={[s.arrow, { backgroundColor: theme.heroEnd }]}><Ionicons name="arrow-forward" size={20} color={theme.onHero} /></View>
      </View>
      <CardGloss width={width} theme={theme} focused={focused} loading={loading} index={index} />
    </MotionPressable>
  </MotionReveal>;
}

function CardGloss({ width, theme, focused, loading, index }: { width: number; theme: ThemePalette; focused: boolean; loading: boolean; index: number }) {
  const reduced = useMotionReduced(), position = useSharedValue(0), gradientId = useId();
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => { const subscription = AppState.addEventListener('change', value => setActive(value === 'active')); return () => subscription.remove(); }, []);
  const enabled = focused && active && !reduced && width > 0;
  useEffect(() => {
    cancelAnimation(position); position.value = 0;
    if (enabled) position.value = withDelay(index * 100, withRepeat(withSequence(withTiming(1, { duration: loading ? 1300 : 1800, easing: Easing.linear }), withDelay(loading ? 250 : 4500, withTiming(0, { duration: 0 }))), -1, false));
    return () => cancelAnimation(position);
  }, [enabled, loading, index, position]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: -width * .7 + position.value * width * 1.7 }] }));
  if (!enabled) return null;
  return <Animated.View accessible={false} pointerEvents="none" style={[s.gloss, { width: width * .7, opacity: loading ? .2 : .075 }, animated]}>
    <Svg width="100%" height="100%"><Defs><LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={theme.onHero} stopOpacity="0" /><Stop offset=".5" stopColor={theme.onHero} stopOpacity="1" /><Stop offset="1" stopColor={theme.onHero} stopOpacity="0" /></LinearGradient></Defs><Rect width="100%" height="100%" fill={`url(#${gradientId})`} /></Svg>
  </Animated.View>;
}

const s = StyleSheet.create({
  card: { borderRadius: 19, borderWidth: .7, padding: 18, gap: 20, justifyContent: 'space-between', overflow: 'hidden', shadowOffset: { width: 0, height: 5 }, shadowOpacity: .1, shadowRadius: 8, elevation: 4 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, section: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  sectionTitle: { fontSize: 15, fontWeight: '700', letterSpacing: -.4 }, title: { fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: -.4 },
  amount: { fontSize: 34, fontWeight: '700', letterSpacing: -1.1 }, caption: { fontSize: 11.5, lineHeight: 17 },
  footer: { flexDirection: 'row', alignItems: 'flex-end', gap: 24 }, arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  track: { height: 3, borderRadius: 3, overflow: 'hidden' }, members: { flexDirection: 'row', alignItems: 'center' }, gloss: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
