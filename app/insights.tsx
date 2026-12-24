import { parseDateKey } from "../src/dates/selection";
import { ScrollingDateRange } from "../components/ScrollingDatePicker";
import BackButton from "../components/BackButton";
import { SafeAreaView } from "react-native-safe-area-context";
import { useThemeTokens } from "../src/ThemeExperience";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
import type { ScrollViewInstance } from 'react-native';
import {
  Dimensions,
  LayoutAnimation,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  View
} from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { financialIntelligence, type InsightSection } from '../src/insights/intelligence';
import { insightDestination } from '../src/insights/navigation';
import { InsightNarratives } from '../components/InsightNarratives';
import { money } from "../src/budget/ledger";
import { useAppStore } from "../src/store";
import type { ThemePalette } from "../src/theme";
import { useWallet } from "../src/wallet/hooks";
import { useDashboardAccounts } from "../src/banking/useDashboardAccounts";
import { dashboardActivity } from "../src/banking/dashboard";
import { OVERVIEW_ID } from "../src/banking/carousel";
import { ALL_ACCOUNTS, bankAccountScope, setFinancialAccountScope, WALLET_ACCOUNT } from "../src/financialAccountContext";
const { width: SCREEN_WIDTH } = Dimensions.get("window");

// Match the smooth expand/collapse behaviour used in Customer Service.
if (
  Platform.OS === "android" &&
  UIManager &&
  typeof UIManager.setLayoutAnimationEnabledExperimental === "function"
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function InsightsScreen() {
  const route = useLocalSearchParams<{ accountId?: string; startDate?: string; endDate?: string; section?: string; insightId?: string }>();
  const { accountId: routeAccountId, startDate: routeStart, endDate: routeEnd } = route;
  const destination = insightDestination(route);
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const handledDestination = useRef('');
  const [sectionPositions, setSectionPositions] = useState<Partial<Record<InsightSection, number>>>({});
  const rememberSection = (section: InsightSection, y: number) => setSectionPositions(current => current[section] === y ? current : { ...current, [section]: y });
  const accountId = typeof routeAccountId === 'string' ? routeAccountId : null;
  React.useEffect(() => {
    setFinancialAccountScope(accountId === OVERVIEW_ID ? WALLET_ACCOUNT : accountId ? bankAccountScope(accountId) : ALL_ACCOUNTS);
  }, [accountId]);
  const store = useAppStore();
  const { transactions, transactionFeedState, transactionFeedError, refreshTransactions } = store;
  const wallet = useWallet();
  const isBank = !!accountId && accountId !== OVERVIEW_ID;
  const linked = useDashboardAccounts(wallet.api.owner || '', {
    token: isBank ? store.token : null, refreshToken: isBank ? store.refreshToken : null,
    saveTokens: async (token, refresh) => { await store.login(token, refresh); },
  });
  const selectedBank = isBank ? linked.accounts.find(account => account.id === accountId && account.status === 'Linked') : undefined;
  const activity = useMemo(() => accountId && (!isBank || selectedBank)
    ? dashboardActivity(selectedBank, wallet.ledger, !!wallet.balance && !wallet.error) : null,
    [accountId, isBank, selectedBank, wallet.ledger, wallet.balance, wallet.error]);
  const activityLoading = accountId ? isBank ? linked.loading : wallet.loading : transactionFeedState === 'idle' || transactionFeedState === 'loading';
  const activityError = accountId ? isBank ? linked.error : wallet.error : transactionFeedError;
  const activityName = accountId ? selectedBank?.bankName || (isBank ? 'Selected bank' : 'TallySpends wallet') : 'All recorded transactions';
  const available = accountId ? !!activity?.available && (!isBank || activity.currency === 'NGN') : transactionFeedState === 'ready';
  const retry = () => { if (isBank) linked.retry(); else if (accountId) void wallet.reload().catch(() => {}); else void refreshTransactions(true).catch(() => {}); };
  useFocusEffect(useCallback(() => { if (!accountId) void refreshTransactions(false).catch(() => {}); }, [accountId, refreshTransactions]));

  const theme = useThemeTokens();
  const styles = useMemo(() => getStyles(theme), [theme]);
  const [activeTab, setActiveTab] = useState<"week" | "month" | "custom">(
    "month",
  );

  // --- CALENDAR DATE PICKER STATES ---
  const [startDate, setStartDate] = useState<Date | null>(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [endDate, setEndDate] = useState<Date | null>(new Date());

  React.useEffect(() => {
    const start = parseDateKey(routeStart), end = parseDateKey(routeEnd);
    if (start && end && start <= end) {
      setStartDate(start); setEndDate(end); setActiveTab("custom");
    }
  }, [routeStart, routeEnd]);

  // Expanded tips state
  const [expandedTipId, setExpandedTipId] = useState<string | null>(null);

  const toggleTip = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedTipId((currentId) => (currentId === id ? null : id));
  };

  const insightTransactions = useMemo(() => activity ? activity.records : accountId ? [] : transactions, [activity, accountId, transactions]);
  const intelligence = useMemo(() => financialIntelligence({ transactions: insightTransactions, period: activeTab,
    start: startDate, end: endDate, historyLimited: accountId === OVERVIEW_ID,
    budgets: !accountId && !store.budgetError ? store.budgetWallet?.budgets : undefined,
  }), [insightTransactions, activeTab, startDate, endDate, accountId, store.budgetWallet, store.budgetError]);
  const { data } = intelligence;
  const tipsLibrary = intelligence.section('categories').map(insight => ({
    id: insight.id, title: insight.title, short: insight.metric + ' recorded spending',
    full: insight.text + '\n\n' + insight.evidence.join('\n'), icon: 'pie-chart-outline'
  }));
  React.useEffect(() => {
    if (destination.insightId?.startsWith('category:')) setExpandedTipId(destination.insightId);
  }, [destination.insightId]);
  const targetSection = destination.section ?? intelligence.all.find(item => item.id === destination.insightId)?.section;
  React.useEffect(() => {
    if (!available || activityLoading || activityError || !targetSection) return;
    if (routeStart && routeEnd && activeTab !== 'custom') return;
    const key = [accountId, routeStart, routeEnd, targetSection, destination.insightId].join('|');
    if (handledDestination.current === key) return;
    const y = sectionPositions[targetSection];
    if (y === undefined) return;
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: false });
      handledDestination.current = key;
    });
    return () => cancelAnimationFrame(frame);
  }, [accountId, routeStart, routeEnd, activeTab, destination.insightId, targetSection, sectionPositions, available, activityLoading, activityError]);
  const heatMapBlocks = data.buckets.map(bucket => !bucket.amount ? theme.surfaceSoft : bucket.amount / data.max > .5 ? theme.accent : theme.accentSoft);
  const largest = [...data.expenses].sort((a,b) => b.kobo - a.kobo)[0];

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      {/* --- HEADER --- */}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <BackButton color={theme.textPrimary} />
        <Text style={styles.headerTitle}>Insights</Text>
        <View style={styles.headerRightPlaceholder} />
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
      >
        <Text style={{ color: theme.textSecondary, marginBottom: 12 }}>{activityName}{accountId === OVERVIEW_ID ? ' · Latest 50 wallet entries' : ''}</Text>
        {activityLoading && <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary }}>Refreshing insights…</Text>}
        {activityError && <TouchableOpacity accessibilityRole="button" onPress={retry}><Text style={{ color: theme.danger }}>{activityError} Tap to retry.</Text></TouchableOpacity>}
        {!available && !activityLoading && !activityError && <Text style={{ color: theme.textSecondary }}>Transaction details for {activityName} are unavailable for these insights.</Text>}
        {available && !data.totalsAvailable && <Text style={{ color: theme.danger }}>{intelligence.story.text}</Text>}
        {available && !activityError && data.totalsAvailable && <>
        {/* --- TIMEFRAME TABS SEGMENTED CONTROL --- */}
        <View style={styles.segmentedControlFrame}>
          <TouchableOpacity
            style={[
              styles.segmentTab,
              activeTab === "week" && styles.segmentTabActive,
            ]}
            onPress={() => setActiveTab("week")}
          >
            <Text
              style={[
                styles.segmentTabText,
                activeTab === "week" && styles.segmentTabTextActive,
              ]}
            >
              This Week
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.segmentTab,
              activeTab === "month" && styles.segmentTabActive,
            ]}
            onPress={() => setActiveTab("month")}
          >
            <Text
              style={[
                styles.segmentTabText,
                activeTab === "month" && styles.segmentTabTextActive,
              ]}
            >
              This Month
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.segmentTab,
              activeTab === "custom" && styles.segmentTabActive,
              styles.customTabFlexRow,
            ]}
            onPress={() => setActiveTab("custom")}
          >
            <Text
              style={[
                styles.segmentTabText,
                activeTab === "custom" && styles.segmentTabTextActive,
                { marginRight: 4 },
              ]}
            >
              Custom
            </Text>
            <Ionicons
              name="calendar-outline"
              size={13}
              color={activeTab === "custom" ? theme.onAccent : theme.textSecondary}
            />
          </TouchableOpacity>
        </View>

        {/* --- DYNAMIC HEADER CONTENT CARD --- */}
        {activeTab !== "custom" ? (
          /* --- MONTHLY SUMMARY HERO CARD --- */
          <View
            style={[
              styles.heroCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={styles.heroSummaryMetaLabel}>
              {activeTab === "week" ? "Weekly Summary" : "Monthly Summary"}
            </Text>
            <Text style={styles.heroSummaryDateLabel}>
              {data.dateTitle}
            </Text>

            <View style={styles.heroContentMainRow}>
              <View style={styles.heroTextLeftLayout}>
                <Text style={styles.heroMainTitleBlurb}>
                  {data.headline}
                </Text>
                <Text style={styles.heroSubTextBody}>
                  {data.description}
                </Text>
              </View>
              <View style={styles.heroGraphRightLayout}>
                <Svg width="120" height="70" viewBox="0 0 120 70">
                  <Path
                    d={data.path}
                    fill="none"
                    stroke={theme.accent}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                  />
                  <Circle cx={data.lastPoint.x} cy={data.lastPoint.y} r="4" fill={theme.accent} />
                </Svg>
              </View>
            </View>

            {/* Quick Metrics Inline Badges Grid */}
            <View style={styles.heroBadgesRowGrid}>
              <View style={styles.heroInlineBadge}>
                <View
                  style={[
                    styles.badgeIconCircle,
                    { backgroundColor: theme.surfaceSoft },
                  ]}
                >
                  <Ionicons name={data.change === null || data.change === 0 ? 'remove-outline' : data.change < 0 ? 'trending-down' : 'trending-up'} size={12} color={theme.accent} />
                </View>
                <Text style={styles.heroInlineBadgeText}>{data.changeLabel}</Text>
              </View>
              <View style={styles.heroInlineBadge}>
                <View
                  style={[
                    styles.badgeIconCircle,
                    {
                      backgroundColor: theme.success,
                      borderRadius: 4,
                      width: 8,
                      height: 8,
                    },
                  ]}
                />
                <Text style={styles.heroInlineBadgeText}>
                  {data.balanceLabel}
                </Text>
              </View>
              <View style={styles.heroInlineBadge}>
                <View
                  style={[
                    styles.badgeIconCircle,
                    { backgroundColor: theme.surfaceSoft },
                  ]}
                >
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={12}
                    color={theme.textSecondary}
                  />
                </View>
                <Text style={styles.heroInlineBadgeText}>
                  Based on {data.selected.length} transactions
                </Text>
              </View>
            </View>

            <View style={styles.heroCardBottomBannerActionRow}>
              <Ionicons
                name="star"
                size={14}
                color={theme.accent}
                style={{ marginRight: 6 }}
              />
              <Text style={styles.heroCardBottomBannerText} numberOfLines={1}>
                {data.highlight}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={12}
                color={theme.textSecondary}
                style={{ marginLeft: "auto" }}
              />
            </View>
          </View>
        ) : (
          <ScrollingDateRange start={startDate ?? new Date()} end={endDate ?? startDate ?? new Date()} theme={theme}
            onChange={(start, end) => { setStartDate(start); setEndDate(end); }} />
        )}

        <InsightNarratives title="Your financial story" items={[intelligence.story]} theme={theme} focusedId={destination.insightId}
          onLayout={event => rememberSection('story', event.nativeEvent.layout.y)} />
        <Text style={{ color: theme.textSecondary, fontSize: 11, lineHeight: 17, marginBottom: 18 }}>{intelligence.coverage}</Text>

        {/* --- EXPENSE CATEGORIES SUMMARY LINES --- */}
        <View style={styles.categoryRowItemLine}>
          <Text style={styles.patternCategoryLabelString}>
            {data.top?.name || "No spending recorded"}
          </Text>
          <Text style={styles.patternCategoryPercentValue}>{data.top ? Math.round(data.top.amount / data.spent * 100) + "%" : "—"}</Text>
        </View>

        {/* --- HEATMAP PATTERNS WIDGET --- */}
        <Text style={styles.patternsWidgetHighlightTextEmphasis}>
          Spending Intensity Map
        </Text>
        <Text style={styles.patternsWidgetSubTextMeta}>
          Recorded spending across the selected date range.
        </Text>

        <View style={styles.gridHeatMapMatrixWrapper}>
          {heatMapBlocks.map((color, idx) => (
            <View
              key={idx}
              accessible
              accessibilityLabel={`${data.buckets[idx].label}: ${money(data.buckets[idx].amount)}, ${data.buckets[idx].count} expenses`}
              style={[
                styles.gridHeatMapIndividualCell,
                { backgroundColor: color },
              ]}
            />
          ))}
        </View>

        <View style={styles.gridHeatMapTimelineLabelsRow}>
          <Text style={styles.timelineLabelText}>{data.start.toLocaleDateString()}</Text>
          <Text style={styles.timelineLabelText}>Selected period</Text>
          <Text style={styles.timelineLabelText}>{data.end.toLocaleDateString()}</Text>
        </View>

        {/* --- TOP VENDORS TRACKING SECTION --- */}
        <View style={styles.vendorFlexContainerRow}>
          <View style={styles.vendorAvatarCirclePlaceholder}>
            <Text style={styles.vendorAvatarInitials}>{largest ? largest.title.slice(0, 2).toUpperCase() : "?"}</Text>
          </View>
          <Text style={styles.vendorLabelStringName}>{largest?.title || "No expenses yet"}</Text>
          <Text style={styles.patternColorIndicatorDot}>{largest ? money(largest.kobo) : "?"}</Text>
        </View>

        <InsightNarratives title="Spending behaviour" items={intelligence.section('behaviour')} theme={theme} focusedId={destination.insightId}
          empty="Patterns will appear as you record expenses across more days. No spending habit has been inferred yet."
          onLayout={event => rememberSection('behaviour', event.nativeEvent.layout.y)} />

        {/* --- DYNAMIC TIPS & RECOMMENDATIONS --- */}
        <View onLayout={event => rememberSection('categories', event.nativeEvent.layout.y)}>
        <Text
          style={[
            styles.patternsWidgetHighlightTextEmphasis,
            { marginTop: 24 },
          ]}
        >
          Category insights
        </Text>
        <Text style={styles.patternsWidgetSubTextMeta}>
          {data.categories.length ? "Tap a category to review your recorded spending." : "Insights will appear when you have recorded expenses."}
        </Text>

        <View style={{ gap: 12, marginBottom: 24 }}>
          {tipsLibrary.map((tip) => {
            const isExpanded = expandedTipId === tip.id;
            return (
              <TouchableOpacity
                key={tip.id}
                accessibilityRole="button"
                accessibilityState={{ expanded: isExpanded }}
                style={[
                  styles.coachRecommendationCardItem,
                  isExpanded && styles.coachCardExpanded,
                ]}
                onPress={() => toggleTip(tip.id)}
                activeOpacity={0.8}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Ionicons
                      name={tip.icon as any}
                      size={18}
                      color={theme.accent}
                    />
                    <Text
                      style={[
                        styles.patternsWidgetHighlightTextEmphasis,
                        { marginTop: 0 },
                      ]}
                    >
                      {tip.title}
                    </Text>
                  </View>
                  <Ionicons
                    name={isExpanded ? "chevron-up" : "chevron-down"}
                    size={16}
                    color={theme.accent}
                  />
                </View>
                <Text
                  style={[
                    styles.patternsWidgetSubTextMeta,
                    { marginTop: 4, marginBottom: 0 },
                  ]}
                >
                  {tip.short}
                </Text>
                {isExpanded && (
                  <Text style={styles.expandedTipBodyText}>{tip.full}</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
        </View>
        <InsightNarratives title="Budget intelligence" items={intelligence.section('budgets')} theme={theme} focusedId={destination.insightId}
          empty={accountId ? 'Your budgets cover all recorded transactions, so they are kept separate from this account’s activity.' : store.budgetError ? 'Budget insights are unavailable. Refresh your current budgets to try again.' : !store.budgetWallet ? 'Loading your current budgets…' : 'No active allocations were found for the current budget period.'}
          onLayout={event => rememberSection('budgets', event.nativeEvent.layout.y)}>
          <Text style={{ color: theme.textSecondary, fontSize: 11, lineHeight: 17 }}>Budget observations use your current budget dates, independently of the activity filter above.</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => accountId ? router.push({ pathname: '/insights', params: { section: 'budgets' } }) : store.budgetError ? void store.reloadBudgetWallet(true) : router.push('/budgetspending')} style={{ paddingVertical: 14 }}>
            <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600' }}>{accountId ? 'View overall budget insights' : store.budgetError ? 'Retry budgets' : 'Review budgets'}</Text>
          </TouchableOpacity>
        </InsightNarratives>
        <InsightNarratives title="Financial opportunities" items={intelligence.section('opportunities')} theme={theme} focusedId={destination.insightId}
          empty="Keep recording activity. Practical suggestions will appear when your spending or budget data supports them."
          onLayout={event => rememberSection('opportunities', event.nativeEvent.layout.y)} />
        <InsightNarratives title="Financial progress" items={intelligence.section('progress')} theme={theme} focusedId={destination.insightId}
          empty={data.historyLimited ? intelligence.coverage : intelligence.comparisonNote}
          onLayout={event => rememberSection('progress', event.nativeEvent.layout.y)} />
        {destination.insightId && !intelligence.all.some(item => item.id === destination.insightId) && <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 19, marginTop: 16 }}>This observation is no longer supported by the available records. The sections above reflect your current data.</Text>}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}

const getStyles = (theme: ThemePalette) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.surface,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: { flexShrink: 1, textAlign: "center",
    fontSize: 18,
    fontWeight: "700",
    color: theme.accent,
  },
  headerRightPlaceholder: {
    width: 32,
  },
  scrollContainer: {
    padding: 16,
    paddingBottom: 100,
  },
  segmentedControlFrame: {
    flexDirection: "row",
    backgroundColor: theme.surfaceSoft,
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
  },
  segmentTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
  segmentTabActive: {
    backgroundColor: theme.accent,
  },
  segmentTabText: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.textSecondary,
  },
  segmentTabTextActive: {
    color: theme.onAccent,
  },
  customTabFlexRow: {
    flexDirection: "row",
  },
  heroCard: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 20,
  },
  heroSummaryMetaLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.textSecondary,
    textTransform: "uppercase",
  },
  heroSummaryDateLabel: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.accent,
    marginVertical: 4,
  },
  heroContentMainRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginVertical: 12,
  },
  heroTextLeftLayout: {
    flex: 1,
    paddingRight: 8,
  },
  heroMainTitleBlurb: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.textPrimary,
    marginBottom: 6,
  },
  heroSubTextBody: {
    fontSize: 12,
    color: theme.textSecondary,
    lineHeight: 16,
  },
  heroGraphRightLayout: {
    justifyContent: "center",
    alignItems: "center",
  },
  heroBadgesRowGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginVertical: 12,
  },
  heroInlineBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.background,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeIconCircle: {
    justifyContent: "center",
    alignItems: "center",
    marginRight: 4,
  },
  heroInlineBadgeText: {
    fontSize: 11,
    color: theme.textSecondary,
    fontWeight: "500",
  },
  heroCardBottomBannerActionRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderColor: theme.border,
    paddingTop: 12,
    marginTop: 4,
  },
  heroCardBottomBannerText: {
    fontSize: 12,
    color: theme.textSecondary,
    fontWeight: "500",
  },
  categoryRowItemLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: theme.surface,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 12,
  },
  patternCategoryLabelString: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.textPrimary,
  },
  patternCategoryPercentValue: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.accent,
  },
  patternsWidgetHighlightTextEmphasis: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.textPrimary,
    marginTop: 12,
    marginBottom: 4,
  },
  patternsWidgetSubTextMeta: {
    fontSize: 12,
    color: theme.textSecondary,
    marginBottom: 14,
  },
  gridHeatMapMatrixWrapper: {
    justifyContent: "space-between",
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 8,
    columnGap: 0,
    backgroundColor: theme.surface,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
  },
  gridHeatMapIndividualCell: {
    width: "12%",
    aspectRatio: 1,
    borderRadius: 6,
  },
  gridHeatMapTimelineLabelsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    marginTop: 6,
    marginBottom: 20,
  },
  timelineLabelText: {
    fontSize: 11,
    color: theme.textSecondary,
    fontWeight: "500",
  },
  vendorFlexContainerRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 10,
  },
  vendorAvatarCirclePlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.border,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  vendorAvatarInitials: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.accent,
  },
  vendorLabelStringName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: theme.textPrimary,
  },
  patternColorIndicatorDot: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.accent,
  },
  coachRecommendationCardItem: {
    backgroundColor: theme.surface,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    marginTop: 10,
  },
  coachCardTopMainRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: -4,
  },
  coachCardExpanded: {
    borderColor: theme.accent,
    backgroundColor: theme.accentSoft,
  },
  expandedTipBodyText: {
    fontSize: 12,
    color: theme.textSecondary,
    lineHeight: 18,
    marginTop: 10,
    borderTopWidth: 1,
    borderColor: theme.border,
    paddingTop: 8,
  },
  chatSectionContainer: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: "hidden",
    marginTop: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  chatHeader: {
    backgroundColor: theme.accent,
    padding: 16,
  },
  chatHeaderTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  chatHeaderTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.onAccent,
  },
  chatHeaderSubtitle: {
    fontSize: 11,
    color: theme.onAccent,
    marginTop: 4,
  },
  chatWindow: {
    padding: 16,
    gap: 12,
    backgroundColor: theme.background,
  },
  messageBubble: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    maxWidth: "85%",
  },
  messageBubbleBot: {
    backgroundColor: theme.surface,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: theme.border,
    borderBottomLeftRadius: 4,
  },
  messageBubbleUser: {
    backgroundColor: theme.accent,
    alignSelf: "flex-end",
    borderBottomRightRadius: 4,
  },
  messageText: {
    fontSize: 13,
    lineHeight: 18,
  },
  messageTextBot: {
    color: theme.textPrimary,
  },
  messageTextUser: {
    color: theme.onAccent,
  },
  chipsLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.textSecondary,
    marginLeft: 16,
    marginTop: 12,
    marginBottom: 6,
  },
  chipsScrollContainer: {
    paddingHorizontal: 16,
    gap: 8,
    paddingBottom: 12,
  },
  chipButton: {
    backgroundColor: theme.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: {
    fontSize: 12,
    color: theme.accent,
    fontWeight: "500",
  },
  chatInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderTopWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.surface,
    gap: 8,
  },
  chatTextInput: {
    flex: 1,
    height: 40,
    backgroundColor: theme.surfaceSoft,
    borderRadius: 20,
    paddingHorizontal: 16,
    fontSize: 13,
    color: theme.textPrimary,
  },
  chatSendButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.accent,
    justifyContent: "center",
    alignItems: "center",
  },
  chatSendButtonDisabled: {
    backgroundColor: theme.textSecondary,
  },
});

