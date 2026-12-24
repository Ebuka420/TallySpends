import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import {
    Image,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DashboardBankCarousel from "../../components/DashboardBankCarousel";
import {
    EmailVerificationBanner,
    useEmailVerification,
} from "../../components/EmailVerification";
import { HomeCarousel } from "../../components/HomeCarousel";
import TransactionReceiptModal from "../../components/TransactionReceiptModal";
import {
    bankSelectionKey,
    OVERVIEW_ID,
    retainedSelection,
    WALLET_SELECTION_KEY,
} from "../../src/banking/carousel";
import {
    dashboardActivity,
    dashboardBankAccounts,
    dashboardInsightCards,
} from "../../src/banking/dashboard";
import { useDashboardAccounts } from "../../src/banking/useDashboardAccounts";
import {
    HomeStageView,
    MotionPressable,
    MotionSwap,
} from "../../src/motion/Motion";
import { usePreferences } from "../../src/settings";
import { useThemeTokens } from "../../src/ThemeExperience";
import {
    clearCompletedTransaction,
    getCompletedTransaction,
    subscribeCompletedTransaction,
} from "../../src/transactionCompletion";
import { useWallet } from "../../src/wallet/hooks";

import { usePlanningPeople } from "../../components/BudgetPeople";
import { PlanningCarousels } from "../../components/PlanningCarousels";
import { TutorialTarget } from "../../components/SmartCoachTutorialLayer";
import {
    bankAccountScope,
    setFinancialAccountScope,
    WALLET_ACCOUNT,
} from "../../src/financialAccountContext";
import { useAppStore } from "../../src/store";
import { getThemePalette } from "../../src/theme";

const categoryMeta: Record<
  string,
  {
    icon: any;
    color: string;
    soft: string;
  }
> = {
  "Food & Dining": {
    icon: "restaurant-outline",
    color: "#A9622C",
    soft: "#F7EEE7",
  },
  Transport: {
    icon: "car-outline",
    color: "#59728F",
    soft: "#EAF0F6",
  },
  Shopping: {
    icon: "bag-handle-outline",
    color: "#846590",
    soft: "#F2ECF5",
  },
  "Bills & Utilities": {
    icon: "document-text-outline",
    color: "#5B7A67",
    soft: "#EAF2EA",
  },
  Entertainment: {
    icon: "film-outline",
    color: "#8A7067",
    soft: "#F4EEEB",
  },
  Others: {
    icon: "ellipsis-horizontal",
    color: "#70706B",
    soft: "#EFEFEB",
  },
};

const formatCurrency = (amount: number, currency = "NGN") =>
  currency === "NGN"
    ? `₦${amount.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    : new Intl.NumberFormat(undefined, { style: "currency", currency }).format(
        amount,
      );

const getTimeLabel = (value?: string) => {
  if (!value) return "Recently added";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Recently added";
  }

  const today = new Date();
  const yesterday = new Date(today);

  yesterday.setDate(today.getDate() - 1);

  const isToday = date.toDateString() === today.toDateString();
  const isYesterday = date.toDateString() === yesterday.toDateString();

  if (isToday) return "Today";
  if (isYesterday) return "Yesterday";

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
};

export default function App() {
  const wallet = useWallet();
  const router = useRouter();
  const settings = usePreferences();
  const preferences = settings.values;

  const store = useAppStore();
  const emailVerification = useEmailVerification();
  const people = usePlanningPeople(store);
  const {
    transactions,
    unreadNotificationCount,
    themePreference,
    themeMode,
    profileFullName,
    profileImage,
    budgetWallet,
    budgetError,
    reloadBudgetWallet,
    trackedBudgetSpending,
    refreshTransactions,
    transactionFeedState,
    transactionFeedError,
  } = store;

  const theme = useThemeTokens();
  const tutorialScrollRef = useRef<any>(null);
  const tutorialScrollOffset = useRef(0);
  const actionIconColor = theme.onAccent;

  const firstName = profileFullName?.trim().split(/\s+/)[0] || "";

  useFocusEffect(
    useCallback(() => {
      void refreshTransactions(false).catch(() => {});
    }, [refreshTransactions]),
  );

  const [balanceVisible, setBalanceVisible] = useState(true);
  const linked = useDashboardAccounts(wallet.api.owner || "", {
    token: store.token,
    refreshToken: store.refreshToken,
    saveTokens: async (token, refresh) => {
      await store.login(token, refresh);
    },
  });
  const [accountMoving, setAccountMoving] = useState(false);
  const [selectedAccountId, setSelectedAccountId] =
    useState(WALLET_SELECTION_KEY);
  const linkedAccounts = useMemo(
    () => dashboardBankAccounts(linked.accounts),
    [linked.accounts],
  );
  const effectiveSelection = retainedSelection(
    selectedAccountId,
    linkedAccounts,
  );
  useEffect(() => {
    if (effectiveSelection !== selectedAccountId)
      setSelectedAccountId(effectiveSelection);
  }, [effectiveSelection, selectedAccountId]);
  useEffect(() => {
    const account = linkedAccounts.find(
      (item) => bankSelectionKey(item.id) === effectiveSelection,
    );
    setFinancialAccountScope(
      account ? bankAccountScope(account.id) : WALLET_ACCOUNT,
    );
  }, [effectiveSelection, linkedAccounts]);
  const selectedAccount = linkedAccounts.find(
    (account) => bankSelectionKey(account.id) === effectiveSelection,
  );
  const effectiveAccountId = selectedAccount?.id || OVERVIEW_ID;
  const activity = useMemo(
    () =>
      dashboardActivity(
        selectedAccount,
        wallet.ledger,
        wallet.balance !== null && !wallet.error,
      ),
    [selectedAccount, wallet.ledger, wallet.balance, wallet.error],
  );
  const scopedInsights = useMemo(
    () => dashboardInsightCards(activity, new Date(), budgetError ? undefined : budgetWallet?.budgets),
    [activity, budgetWallet, budgetError],
  );
  const openSelectedInsights = () =>
    router.push({
      pathname: "/insights",
      params: { accountId: effectiveAccountId },
    });
  const receiptId = useSyncExternalStore(
    subscribeCompletedTransaction,
    getCompletedTransaction,
    getCompletedTransaction,
  );
  const receipt = transactions.find((tx) => tx.id === receiptId) || null;
  const [receiptReady, setReceiptReady] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setReceiptReady(false);
      if (!receiptId) return;
      // Let the previous native sheet dismiss and the dashboard transition finish.
      const timer = setTimeout(() => setReceiptReady(true), 450);
      return () => {
        clearTimeout(timer);
        setReceiptReady(false);
      };
    }, [receiptId]),
  );

  const recentTransactions = useMemo(() => {
    return [...transactions]
      .sort((a, b) => {
        const aTime = new Date(a.date || 0).getTime();
        const bTime = new Date(b.date || 0).getTime();

        return bTime - aTime;
      })
      .slice(0, 3);
  }, [transactions]);

  return (
    <SafeAreaView
      style={[
        styles.screen,
        {
          backgroundColor: theme.background,
        },
      ]}
    >
      <ScrollView
        ref={tutorialScrollRef}
        onScroll={(event) => {
          tutorialScrollOffset.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={
              wallet.loading ||
              linked.loading ||
              transactionFeedState === "loading"
            }
            onRefresh={() => {
              linked.retry();
              void wallet.reload().catch(() => {});
              void refreshTransactions(true).catch(() => {});
              void reloadBudgetWallet(true);
            }}
            tintColor={theme.accent}
          />
        }
      >
        <EmailVerificationBanner />
        {/* Header Container */}
        <View style={styles.headerContainer}>
          <MotionPressable
            style={styles.profileContainer}
            onPress={() => router.push("/profile")}
          >
            <HomeStageView
              stage="profile"
              kind="scale"
              style={[
                styles.avatarWrapper,
                {
                  backgroundColor: theme.accentSoft,
                  overflow: "hidden",
                },
              ]}
            >
              {profileImage ? (
                <Image
                  source={{ uri: profileImage }}
                  style={{ width: 40, height: 40, borderRadius: 20 }}
                />
              ) : (
                <Ionicons name="person" size={20} color={theme.textPrimary} />
              )}
            </HomeStageView>
            {emailVerification.status?.emailVerified === false && (
              <View
                accessibilityLabel="Email verification needed"
                style={{
                  position: "absolute",
                  top: 0,
                  left: 29,
                  width: 17,
                  height: 17,
                  borderRadius: 9,
                  backgroundColor: theme.accent,
                  borderWidth: 1.5,
                  borderColor: theme.background,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    color: theme.onAccent,
                    fontSize: 10,
                    lineHeight: 12,
                    fontWeight: "900",
                  }}
                >
                  !
                </Text>
              </View>
            )}

            <HomeStageView stage="greeting" style={styles.greetingTextWrap}>
              <Text
                style={[
                  styles.greetingText,
                  {
                    color: theme.textPrimary,
                  },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {firstName ? `Hi, ${firstName}` : "Hi"}
              </Text>
            </HomeStageView>
          </MotionPressable>

          <HomeStageView
            stage="controls"
            kind="scale"
            style={styles.headerIcons}
          >
            <TutorialTarget
              id="home-qr"
              scrollRef={tutorialScrollRef}
              scrollOffsetRef={tutorialScrollOffset}
            >
              <MotionPressable
                style={[
                  styles.iconButton,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
                onPress={() => router.push("/request")}
              >
                <Ionicons
                  name="qr-code-outline"
                  size={18}
                  color={theme.textPrimary}
                />
              </MotionPressable>
            </TutorialTarget>

            <MotionPressable
              style={[
                styles.iconButton,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  position: "relative",
                },
              ]}
              onPress={() => router.push("/notifications")}
            >
              <Ionicons
                name="notifications-outline"
                size={20}
                color={theme.textPrimary}
              />
              {unreadNotificationCount > 0 && (
                <View
                  style={{
                    position: "absolute",
                    top: -3,
                    right: -3,
                    minWidth: 16,
                    height: 16,
                    borderRadius: 8,
                    backgroundColor: theme.accent,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 3,
                    borderWidth: 1.5,
                    borderColor: theme.surface,
                  }}
                >
                  <Text
                    style={{
                      color: theme.onAccent,
                      fontSize: 9,
                      fontWeight: "800",
                    }}
                  >
                    {unreadNotificationCount > 9
                      ? "9+"
                      : unreadNotificationCount}
                  </Text>
                </View>
              )}
            </MotionPressable>

            <MotionPressable
              style={[
                styles.iconButton,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
              onPress={() => router.push("/customerservice")}
            >
              <Ionicons
                name="headset-outline"
                size={20}
                color={theme.textPrimary}
              />
            </MotionPressable>
          </HomeStageView>
        </View>

        <TutorialTarget
          id="home-overview"
          scrollRef={tutorialScrollRef}
          scrollOffsetRef={tutorialScrollOffset}
        >
          {/* Balance Section */}
          <HomeStageView stage="card" kind="card">
            <DashboardBankCarousel
              accounts={linkedAccounts}
              selectedId={effectiveSelection}
              onSelect={setSelectedAccountId}
              onMovingChange={setAccountMoving}
              balance={wallet.balance ? wallet.balance.balanceKobo / 100 : null}
              visible={settings.loaded && balanceVisible}
              onToggleBalance={() => setBalanceVisible((visible) => !visible)}
              onLink={() => router.push("/linkbank")}
              onOpenAccounts={(accountId) =>
                accountId
                  ? router.push({
                      pathname: "/linkedcards",
                      params: { accountId },
                    })
                  : router.push("/wallet")
              }
              theme={theme}
              dark={themeMode === "dark"}
              loading={linked.loading}
              error={linked.error}
              onRetry={linked.retry}
              walletLoading={wallet.loading}
              walletError={wallet.error}
              onRetryWallet={() => {
                void wallet.reload().catch(() => {});
              }}
            />
          </HomeStageView>
          {/* Quick Actions */}
          <View style={styles.quickActions}>
            <HomeStageView stage="deposit">
              <MotionPressable
                style={styles.action}
                onPress={() => router.push("/deposit")}
              >
                <View
                  style={[
                    styles.actionIcon,
                    {
                      backgroundColor: theme.accent,
                      shadowColor: theme.accent,
                    },
                  ]}
                >
                  <Ionicons
                    name="download-outline"
                    size={22}
                    color={actionIconColor}
                  />
                </View>

                <Text
                  style={[
                    styles.actionText,
                    {
                      color: theme.textPrimary,
                    },
                  ]}
                >
                  Deposit
                </Text>
              </MotionPressable>
            </HomeStageView>

            <HomeStageView stage="withdraw">
              <MotionPressable
                style={styles.action}
                onPress={() => router.push("/withdraw")}
              >
                <View
                  style={[
                    styles.actionIcon,
                    {
                      backgroundColor: theme.accent,
                      shadowColor: theme.accent,
                    },
                  ]}
                >
                  <Ionicons
                    name="arrow-up-outline"
                    size={20}
                    color={actionIconColor}
                  />
                </View>

                <Text
                  style={[
                    styles.actionText,
                    {
                      color: theme.textPrimary,
                    },
                  ]}
                >
                  Withdraw
                </Text>
              </MotionPressable>
            </HomeStageView>

            <HomeStageView stage="transfer">
              <MotionPressable
                style={styles.action}
                onPress={() => router.push("/transfer")}
              >
                <View
                  style={[
                    styles.actionIcon,
                    {
                      backgroundColor: theme.accent,
                      shadowColor: theme.accent,
                    },
                  ]}
                >
                  <Ionicons
                    name="swap-horizontal-outline"
                    size={21}
                    color={actionIconColor}
                  />
                </View>

                <Text
                  style={[
                    styles.actionText,
                    {
                      color: theme.textPrimary,
                    },
                  ]}
                >
                  Transfer
                </Text>
              </MotionPressable>
            </HomeStageView>
          </View>
        </TutorialTarget>
        {preferences.showInsights && (
          <HomeStageView stage="insights">
            <MotionSwap identity={effectiveSelection} hidden={accountMoving}>
              <TutorialTarget
                id="home-insights"
                scrollRef={tutorialScrollRef}
                scrollOffsetRef={tutorialScrollOffset}
              >
                <HomeCarousel
                  key={effectiveSelection}
                  title="Smart insights"
                  link="See all"
                  onViewAll={openSelectedInsights}
                  theme={theme}
                  themeMode={themeMode}
                  themePreference={themePreference}
                  cards={scopedInsights.map((insight) => ({
                    ...insight,
                    onPress: () => router.push({ pathname: '/insights', params: {
                      accountId: insight.overall ? undefined : effectiveAccountId, section: insight.section, insightId: insight.id,
                      startDate: insight.startDate, endDate: insight.endDate,
                    } }),
                  }))}
                  emptyState={{
                    icon: "bulb-outline",
                    title: "No insights yet",
                    message:
                      "Link a bank account or record some transactions to see personalised insights here.",
                  }}
                />
              </TutorialTarget>
            </MotionSwap>
          </HomeStageView>
        )}

        <PlanningCarousels
          wallet={budgetWallet}
          trackedBudgetSpending={trackedBudgetSpending}
          themeMode={themeMode}
          themePreference={themePreference}
          theme={theme}
          people={people}
          error={budgetError}
          retry={reloadBudgetWallet}
          showSavings={preferences.showSavings}
          showBudgets={preferences.showBudgets}
          autoAdjustLayout={preferences.autoAdjustLayout}
          tutorialScrollRef={tutorialScrollRef}
          tutorialScrollOffsetRef={tutorialScrollOffset}
        />

        <HomeStageView stage="activity">
          {/* Recent Transactions */}
          <View
            style={[
              styles.sectionHeader,
              {
                marginTop: 24,
              },
            ]}
          >
            <Text
              style={[
                styles.sectionTitle,
                {
                  color: theme.textPrimary,
                },
              ]}
            >
              Recent transactions
            </Text>

            <MotionPressable
              onPress={() => router.push("/transaction-history")}
            >
              <Text
                style={[
                  styles.viewAllText,
                  {
                    color: theme.accentSecondary,
                  },
                ]}
              >
                View all
              </Text>
            </MotionPressable>
          </View>

          <Text
            style={{
              color: theme.textSecondary,
              fontSize: 11,
              paddingBottom: 8,
            }}
          >
            Your account activity
          </Text>
          {transactionFeedError ? (
            <MotionPressable
              accessibilityRole="button"
              onPress={() => void refreshTransactions(true).catch(() => {})}
              style={{ paddingBottom: 8 }}
            >
              <Text style={{ color: theme.accent, fontSize: 11 }}>
                Couldn’t refresh your transactions. Tap to retry.
              </Text>
            </MotionPressable>
          ) : transactionFeedState === "loading" ? (
            <Text
              style={{
                color: theme.textSecondary,
                fontSize: 11,
                paddingBottom: 8,
              }}
            >
              Refreshing your transactions…
            </Text>
          ) : null}

          <View
            style={[
              styles.transactionsContainer,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            {recentTransactions.length > 0 ? (
              recentTransactions.map((tx, index) => {
                const isIncome = tx.type === "income";

                const meta =
                  categoryMeta[tx.category || "Others"] || categoryMeta.Others;

                return (
                  <View key={tx.id || `${tx.title}-${index}`}>
                    <Transaction
                      icon={isIncome ? "arrow-down-outline" : meta.icon}
                      tint={isIncome ? theme.accentSoft : meta.soft}
                      color={isIncome ? theme.success : theme.accent}
                      name={tx.title || "Transaction"}
                      category={
                        tx.status
                          ? `${tx.category} · ${tx.status}`
                          : tx.category || "Others"
                      }
                      amount={`${isIncome ? "+" : "-"}${formatCurrency(
                        Number(tx.amount || 0),
                        typeof tx.currency === "string" ? tx.currency : "NGN",
                      )}`}
                      time={getTimeLabel(tx.date)}
                      positive={isIncome}
                      theme={theme}
                    />

                    {index < recentTransactions.length - 1 && (
                      <View
                        style={[
                          styles.rowDivider,
                          {
                            backgroundColor: theme.border,
                          },
                        ]}
                      />
                    )}
                  </View>
                );
              })
            ) : (
              <View
                style={[
                  styles.emptyStateCard,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.emptyStateText,
                    {
                      color: theme.textSecondary,
                    },
                  ]}
                >
                  {transactionFeedError
                    ? "Your transactions couldn't be loaded."
                    : transactionFeedState !== "ready"
                      ? "Loading your transactions…"
                      : "No transactions yet."}
                </Text>
              </View>
            )}
          </View>
        </HomeStageView>
      </ScrollView>
      <TransactionReceiptModal
        visible={receiptReady && !!receipt}
        transaction={receipt}
        onClose={clearCompletedTransaction}
        onViewReceipt={() => {
          if (!receipt) return;
          clearCompletedTransaction();
          router.push({
            pathname: "/transaction-details",
            params: { id: receipt.id },
          });
        }}
      />
    </SafeAreaView>
  );
}

function Transaction({
  icon,
  tint,
  color,
  name,
  category,
  amount,
  time,
  positive = false,
  theme,
}: {
  icon: any;
  tint: string;
  color: string;
  name: string;
  category: string;
  amount: string;
  time: string;
  positive?: boolean;
  theme: ReturnType<typeof getThemePalette>;
}) {
  return (
    <MotionPressable style={styles.transactionItem}>
      <View style={styles.transLeft}>
        <View
          style={[
            styles.transIconCircle,
            {
              backgroundColor: tint,
            },
          ]}
        >
          <Ionicons name={icon} size={18} color={color} />
        </View>

        <View style={styles.transTextWrap}>
          <Text
            style={[
              styles.transName,
              {
                color: theme.textPrimary,
              },
            ]}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
          >
            {name}
          </Text>

          <Text
            style={[
              styles.transCategory,
              {
                color: theme.textSecondary,
              },
            ]}
          >
            {category}
          </Text>
        </View>
      </View>

      <View style={styles.transRight}>
        <Text
          style={[
            styles.transAmount,
            {
              color: theme.textPrimary,
            },
            positive && {
              color: theme.success,
            },
          ]}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
        >
          {amount}
        </Text>

        <Text
          style={[
            styles.transTime,
            {
              color: theme.textSecondary,
            },
          ]}
        >
          {time}
        </Text>
      </View>
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },

  container: {
    flex: 1,
  },

  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 110,
  },

  headerContainer: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },

  profileContainer: {
    alignItems: "center",
    flexDirection: "row",
    flex: 1,
    minWidth: 0,
    marginRight: 6,
  },

  greetingTextWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },

  avatarWrapper: {
    alignItems: "center",
    borderRadius: 20,
    height: 40,
    justifyContent: "center",
    marginRight: 10,
    width: 40,
    flexShrink: 0,
  },

  greetingText: {
    fontSize: 14,
    fontWeight: "700",
  },

  headerIcons: {
    flexDirection: "row",
    gap: 8,
    flexShrink: 0,
    alignItems: "center",
  },

  iconButton: {
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1,
    height: 36,
    justifyContent: "center",
    width: 36,
    // subtle shadow for depth
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },

  quickActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    marginTop: 15,
    marginBottom: 26,
  },

  action: {
    alignItems: "center",
    minWidth: 64,
    minHeight: 64,
  },

  actionIcon: {
    alignItems: "center",
    borderRadius: 24,
    elevation: 4,
    height: 46,
    justifyContent: "center",
    shadowOffset: {
      width: 0,
      height: 5,
    },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    width: 46,
  },

  actionText: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 8,
  },

  sectionHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
    marginTop: 23,
  },

  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.35,
  },

  viewAllText: {
    fontSize: 12,
    fontWeight: "600",
  },

  transactionsContainer: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: "hidden",
  },

  transactionItem: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 74,
    paddingHorizontal: 15,
    paddingVertical: 12,
    gap: 10,
  },

  transLeft: {
    alignItems: "flex-start",
    flexDirection: "row",
    flex: 1,
    minWidth: 0,
  },

  transIconCircle: {
    alignItems: "center",
    borderRadius: 13,
    height: 40,
    justifyContent: "center",
    marginRight: 12,
    width: 40,
  },

  transTextWrap: {
    flex: 1,
    minWidth: 0,
    marginRight: 6,
  },

  transName: {
    fontSize: 14,
    fontWeight: "600",
    flexShrink: 1,
    flexWrap: "wrap",
  },

  transCategory: {
    fontSize: 11,
    marginTop: 3,
    flexWrap: "wrap",
  },

  transRight: {
    alignItems: "flex-end",
    flexShrink: 1,
    marginLeft: 8,
    maxWidth: 112,
    minWidth: 0,
  },

  transAmount: {
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
    flexWrap: "wrap",
  },

  transTime: {
    fontSize: 11,
    marginTop: 3,
  },

  rowDivider: {
    height: 1,
    marginLeft: 67,
  },

  emptyStateCard: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 18,
    width: "100%",
  },

  emptyStateText: {
    fontSize: 13,
    textAlign: "center",
  },
});
