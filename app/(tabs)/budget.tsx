import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View, type ScrollViewInstance } from "react-native";
import { useThemeTokens } from "../../src/ThemeExperience";
import { useAppStore } from "../../src/store";
import { PlanningSheet } from "../../components/PlanningUI";
import { BudgetButton, BudgetCopy } from "../../components/BudgetUI";
import PlanningPreviewCard from "../../components/PlanningPreviewCard";
import { mainPlanningPreview, withPreviewProfile, type PlanningSection } from "../../src/budget/mainPreview";
import { useBuckets } from "../../src/budget/useBuckets";
import { bucketPreview } from "../../src/budget/buckets";
import { money, today } from "../../src/budget/ledger";
import { TutorialTarget } from "../../components/SmartCoachTutorialLayer";

const sections = [
  { key: 'budget' as const, route: '/budgetspending' as const, target: 'budget-items' },
  { key: 'savings' as const, route: '/savingsprogress' as const, target: 'budget-savings' },
  { key: 'ajo' as const, route: '/ajo' as const, target: 'budget-ajo' },
];

export default function BudgetScreen() {
  const router = useRouter(), theme = useThemeTokens(), buckets = useBuckets();
  const { budgetWallet: wallet, budgetError, savingsError, ajoError, reloadBudgetWallet, profileTallyTag, profileFullName, profileImage } = useAppStore();
  const tutorialScrollRef = useRef<ScrollViewInstance>(null), tutorialScrollOffset = useRef(0);
  const [info, setInfo] = useState(false), [focused, setFocused] = useState(false), [refreshing, setRefreshing] = useState(false);
  const refreshLock = useRef(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const errors: Record<PlanningSection, string | null> = { budget: budgetError, savings: savingsError, ajo: ajoError };
  const balance = buckets.snapshot?.freeBalanceKobo ?? (wallet?.planningErrors?.balance ? null : wallet?.openingBalance ?? null);
  const balanceLoading = !wallet && !budgetError && !savingsError && !ajoError;
  const refresh = async () => {
    if (refreshLock.current) return;
    refreshLock.current = true; setRefreshing(true);
    try { await Promise.all([reloadBudgetWallet(), buckets.reload()]); } finally { refreshLock.current = false; setRefreshing(false); }
  };
  return <SafeAreaView style={[s.safe, { backgroundColor: theme.background }]}>
    <ScrollView ref={tutorialScrollRef} onScroll={event => { tutorialScrollOffset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={16}
      contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={theme.accent} colors={[theme.accent]} />}>
      <View style={s.header}>
        <View style={s.row}><Text accessibilityRole="header" style={[s.title, { color: theme.textPrimary, flex: 1 }]}>Budget</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="How Budget works" onPress={() => setInfo(true)} style={s.info}>
            <Ionicons name="information-circle-outline" size={24} color={theme.accent} />
          </TouchableOpacity>
        </View>
        <Text style={[s.copy, { color: theme.textSecondary }]}>Plan a little. Make room for more.</Text>
      </View>
      <TutorialTarget id="budget-available" scrollRef={tutorialScrollRef} scrollOffsetRef={tutorialScrollOffset}>
        <View style={[s.overview, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[s.overline, { color: theme.textSecondary }]}>AVAILABLE TO PLAN</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[s.balance, { color: theme.textPrimary, fontSize: balance === null ? 20 : 30 }]}>{balanceLoading ? 'Loading balance...' : balance === null ? 'Balance unavailable' : money(balance)}</Text>
          <Text style={[s.copy, { color: theme.textSecondary }]}>{balance === null ? 'Pull down to refresh your plans and balance.' : buckets.snapshot ? 'Available wallet balance after budget allocations' : 'Reported TallySpends wallet balance'}</Text>
        </View>
      </TutorialTarget>
      <View style={s.cards}>{sections.map((section, index) => <TutorialTarget key={section.key} id={section.target} scrollRef={tutorialScrollRef} scrollOffsetRef={tutorialScrollOffset}>
        <PlanningPreviewCard preview={withPreviewProfile(section.key === 'budget' ? bucketPreview(buckets.snapshot, buckets.drafts, buckets.loading, buckets.error, today()) : mainPlanningPreview(section.key, wallet, errors[section.key], profileTallyTag, today()), { tag: profileTallyTag, displayName: profileFullName || 'You', avatarUri: profileImage || undefined })}
          theme={theme} focused={focused} index={index} onPress={() => router.push(section.route)} />
      </TutorialTarget>)}</View>
    </ScrollView>
    <PlanningSheet visible={info} theme={theme} title="Make the most of Budget" onClose={() => setInfo(false)}>
      {[
        { title: 'Budgets', icon: 'pie-chart-outline' as const, text: 'Give your spending money a purpose. Open Budgets to review your buckets and unfunded drafts.' },
        { title: 'Savings', icon: 'wallet-outline' as const, text: 'Follow your active goal and recorded contributions. Open Savings to create a goal or record progress.' },
        { title: 'Ajo Circles', icon: 'people-outline' as const, text: 'See your contribution, group members and current collection status. Open Ajo Circles to manage your groups.' },
      ].map(item => <View key={item.title} style={{ gap: 8, paddingVertical: 10 }}><View style={[s.row, { gap: 9 }]}><Ionicons name={item.icon} size={21} color={theme.accent} /><Text style={{ fontWeight: '700', color: theme.textPrimary }}>{item.title}</Text></View><BudgetCopy theme={theme}>{item.text}</BudgetCopy></View>)}
      <BudgetButton theme={theme} title="Got it" pill onPress={() => setInfo(false)} />
    </PlanningSheet>
  </SafeAreaView>;
}
const s = StyleSheet.create({
  safe: { flex: 1 }, content: { padding: 20, paddingTop: 24, paddingBottom: 110 },
  header: { marginBottom: 20, gap: 4 }, row: { flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -.6 }, info: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  copy: { fontSize: 12, lineHeight: 18 }, overline: { fontSize: 10, letterSpacing: 1.4, fontWeight: '600' }, balance: { fontWeight: '700', letterSpacing: -.8 },
  overview: { borderRadius: 19, padding: 18, gap: 8, borderWidth: .7, marginBottom: 20 }, cards: { gap: 18 },
});
