import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { ScrollViewInstance } from "react-native";
import {
    ActivityIndicator,
    FlatList,
    ScrollView,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
} from "react-native";
import Animated, {
    useAnimatedScrollHandler,
    useAnimatedStyle,
    useSharedValue,
    type SharedValue,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import {
    HomeStageView,
    MotionPressable as Pressable,
    useMotionReduced,
} from "../src/motion/Motion";
import { cardMotion } from "../src/motion/tokens";

import type { LinkedBankAccount } from "../src/banking/backend";
import { bankCardPalette } from "../src/banking/branding";
import {
    cardIndexAtOffset,
    carouselAccounts,
    carouselMetrics,
    carouselRenderCards,
    circularCardIndex,
    WALLET_SELECTION_KEY,
    type CarouselCard,
} from "../src/banking/carousel";
import { dashboardBankAccounts } from "../src/banking/dashboard";
import type { ThemePalette } from "../src/theme";
import BankLogo from "./BankLogo";

import { useSafeAreaInsets } from "react-native-safe-area-context";
import BrandMark from "./BrandMark";
import { TutorialTarget } from "./SmartCoachTutorialLayer";

type Props = {
  accounts: LinkedBankAccount[];
  selectedId: string;
  onSelect: (id: string) => void;
  balance: number | null;
  visible: boolean;
  onToggleBalance: () => void;
  onLink: () => void;
  onOpenAccounts: (accountId?: string) => void;
  theme: ThemePalette;
  dark: boolean;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  walletLoading: boolean;
  walletError: string | null;
  onRetryWallet: () => void;
  onMovingChange?: (moving: boolean) => void;
};

function CardFace({
  card,
  width,
  height,
  index,
  stride,
  offset,
  ...props
}: Props & {
  card: CarouselCard;
  width: number;
  height: number;
  index: number;
  stride: number;
  offset: SharedValue<number>;
}) {
  const reduced = useMotionReduced();
  const depth = useAnimatedStyle(() => ({
    transform: [
      { scale: cardMotion(offset.value, index, stride, reduced).scale },
    ],
  }));
  const parallax = useAnimatedStyle(() => ({
    transform: [
      { translateX: cardMotion(offset.value, index, stride, reduced).parallax },
    ],
  }));
  const appearance = props.theme;
  const account = card.account;
  // Logos come only from the existing local catalogue; never fetch a guessed URL.
  const brand = account
    ? bankCardPalette(account)
    : {
        background: props.theme.hero,
        ink: props.theme.onHero,
        border: props.theme.border,
        badge: props.theme.heroEnd,
      };
  const color = brand.background;
  const ink = brand.ink;
  const amount = account ? account.availableBalance : props.balance;
  let formatted =
    !account && props.walletLoading
      ? "Loading balance…"
      : "Balance unavailable";
  if (typeof amount === "number" && Number.isFinite(amount)) {
    if (!account || account.currency === "NGN")
      formatted = `₦${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    else if (account.currency) {
      try {
        formatted = new Intl.NumberFormat(undefined, {
          style: "currency",
          currency: account.currency,
        }).format(amount);
      } catch {
        formatted = "Balance unavailable";
      }
    }
  }
  return (
    <Animated.View style={[{ width, height }, depth]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          account
            ? `Open ${account.bankName} account insights`
            : "Open sandbox wallet"
        }
        onPress={() => props.onOpenAccounts(account?.id)}
        style={[
          styles.card,
          {
            width,
            height,
            backgroundColor: color,
            borderColor: brand?.border ?? appearance.border,
            shadowColor: appearance.shadow,
          },
        ]}
      >
        <Animated.View pointerEvents="none" style={[styles.pattern, parallax]}>
          <Svg width={width} height={height} viewBox="0 0 360 220">
            <Path
              d="M286 -20 C140 22 176 133 350 166 M225 239 C82 21 342 57 390 149 M365 -20 C305 72 291 120 381 216"
              stroke={ink}
              opacity={account ? 0.18 : 0.11}
              strokeWidth="0.7"
              fill="none"
            />
            <Path
              d="M285 154 v-18 m7 18 v-27 m7 27 v-36"
              stroke={ink}
              opacity="0.08"
              strokeWidth="5"
            />
          </Svg>
        </Animated.View>
        <View style={styles.cardHeader}>
          <View style={styles.brand}>
            {account ? (
              <BankLogo
                bank={account}
                onCard
                size={34}
                fallbackSize={22}
                color={ink}
              />
            ) : (
              <BrandMark
                size={28}
                palette={{
                  ...appearance,
                  logoStart: appearance.logoOnHeroStart,
                  logoMiddle: appearance.logoOnHeroMiddle,
                  logoEnd: appearance.logoOnHeroEnd,
                }}
              />
            )}
            <Text numberOfLines={1} style={[styles.brandName, { color: ink }]}>
              {account?.bankName || "TallySpends"}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Link bank account"
            hitSlop={8}
            onPress={(event) => {
              event.stopPropagation();
              props.onLink();
            }}
            style={styles.link}
          >
            <Text style={[styles.overview, { color: ink }]}>
              {account
                ? account.status === "Disconnected"
                  ? "Disconnected"
                  : "Sandbox"
                : "Sandbox"}
            </Text>
            <Ionicons name="add-circle-outline" size={16} color={ink} />
          </Pressable>
        </View>
        <View style={styles.middle}>
          <Svg width={39} height={29} viewBox="0 0 39 29" accessible={false}>
            <Defs>
              <LinearGradient id="chip" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#D1C2A4" />
                <Stop offset="0.45" stopColor="#FAF1DF" />
                <Stop offset="1" stopColor="#BAA98D" />
              </LinearGradient>
            </Defs>
            <Rect
              x="0.5"
              y="0.5"
              width="38"
              height="28"
              rx="5"
              fill="url(#chip)"
              stroke="#A49272"
              strokeWidth="0.5"
            />
            <Path
              d="M14 0 v7 l-4 4 v8 l4 3 v7 M25 0 v7 l4 4 v8 l-4 3 v7 M0 10 h10 M29 10 h10 M0 19 h10 M29 19 h10 M14 7 h11 M14 22 h11"
              fill="none"
              stroke="#9C896A"
              strokeWidth="0.6"
            />
          </Svg>
          {account?.maskedAccountNumber && (
            <Text style={[styles.identifier, { color: ink }]}>
              {account.maskedAccountNumber}
            </Text>
          )}
        </View>
        <View style={styles.amountRow}>
          <HomeStageView stage="balance" kind="fade" style={styles.amountWrap}>
            <Pressable
              style={{ minHeight: 44, justifyContent: "flex-end" }}
              accessibilityRole="button"
              accessibilityLabel={
                props.visible ? "Hide balance" : "Show balance"
              }
              onPress={(event) => {
                event.stopPropagation();
                props.onToggleBalance();
              }}
            >
              <Text style={[styles.balanceLabel, { color: ink }]}>
                AVAILABLE BALANCE
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.55}
                style={[
                  styles.amount,
                  {
                    color: ink,
                    fontSize:
                      amount == null || (account && !account.currency)
                        ? 18
                        : Math.min(38, width * 0.106),
                  },
                ]}
              >
                {props.visible ? formatted : "********"}
              </Text>
            </Pressable>
          </HomeStageView>
          <TutorialTarget
            id={
              account ? `home-account-arrow-${account.id}` : "home-wallet-arrow"
            }
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                account ? "View linked account insights" : "Open sandbox wallet"
              }
              onPress={(event) => {
                event.stopPropagation();
                props.onOpenAccounts(account?.id);
              }}
              style={[
                styles.currencyBadge,
                { backgroundColor: brand?.badge ?? appearance.accentSoft },
              ]}
            >
              <Ionicons name="arrow-forward" size={20} color={ink} />
            </Pressable>
          </TutorialTarget>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export default function DashboardBankCarousel(props: Props) {
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const safeArea = useSafeAreaInsets();
  const screenWidth = windowWidth - safeArea.left - safeArea.right;
  const {
    width,
    height: cardHeight,
    stride,
    inset,
    trailingInset,
  } = carouselMetrics(screenWidth);
  const height = Math.max(cardHeight, 190 + Math.max(0, fontScale - 1) * 75);
  const actualCards = useMemo(
    () => carouselAccounts(dashboardBankAccounts(props.accounts)),
    [props.accounts],
  );
  const count = actualCards.length;
  const selectedIndex = Math.max(
    0,
    actualCards.findIndex((card) => card.selectionKey === props.selectedId),
  );
  const cards = useMemo(() => carouselRenderCards(actualCards), [actualCards]);
  const { onMovingChange } = props;
  const offset = useSharedValue((selectedIndex + (count > 1 ? 1 : 0)) * stride);
  const onScroll = useAnimatedScrollHandler((event) => {
    offset.value = event.contentOffset.x;
  });
  const dragEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (dragEnd.current) clearTimeout(dragEnd.current);
    },
    [],
  );
  const signature = actualCards.map((card) => card.selectionKey).join("|");
  const reduced = useMotionReduced();
  const list = useRef<FlatList<(typeof cards)[number]>>(null);
  const indicators = useRef<ScrollViewInstance>(null);
  const visibleIndex = useRef(0);
  const layout = useRef("");
  const indicatorWidth = Math.min(count * 36, screenWidth - 96);
  const indicatorOffset = Math.max(
    0,
    Math.min(
      count * 36 - indicatorWidth,
      selectedIndex * 36 - (indicatorWidth - 36) / 2,
    ),
  );
  useEffect(() => {
    indicators.current?.scrollTo({
      x: indicatorOffset,
      animated: reduced === false,
    });
  }, [indicatorOffset, reduced]);
  useEffect(() => {
    const nextLayout = `${signature}:${stride}`;
    // Preserve the selected account when records arrive, are reordered/removed,
    // or the screen changes size. Ordinary swipes must not trigger scroll resets.
    if (
      layout.current !== nextLayout ||
      visibleIndex.current !== selectedIndex
    ) {
      layout.current = nextLayout;
      visibleIndex.current = selectedIndex;
      if (dragEnd.current) clearTimeout(dragEnd.current);
      offset.set((selectedIndex + (count > 1 ? 1 : 0)) * stride);
      list.current?.scrollToOffset({ offset: offset.value, animated: false });
      onMovingChange?.(false);
    }
  }, [signature, stride, selectedIndex, count, offset, onMovingChange]);

  const { onSelect } = props;
  const commit = useCallback(
    (index: number) => {
      const logical = circularCardIndex(index, count);
      if (visibleIndex.current === logical) return;
      visibleIndex.current = logical;
      onSelect(actualCards[logical]?.selectionKey || WALLET_SELECTION_KEY);
      if (reduced === false) void Haptics.selectionAsync().catch(() => {});
    },
    [actualCards, count, onSelect, reduced],
  );
  const settle = (reportedOffset?: number) => {
    if (dragEnd.current) clearTimeout(dragEnd.current);
    const physical = cardIndexAtOffset(
      reportedOffset ?? offset.value,
      stride,
      cards.length,
    );
    const logical =
      count > 1
        ? physical === 0
          ? count - 1
          : physical === count + 1
            ? 0
            : physical - 1
        : physical;
    const centered = logical + (count > 1 ? 1 : 0);
    if (count > 1 && physical !== centered) {
      offset.set(centered * stride);
      list.current?.scrollToOffset({
        offset: centered * stride,
        animated: false,
      });
    }
    commit(logical);
    onMovingChange?.(false);
  };
  const select = (index: number) => {
    const logical = circularCardIndex(index, count);
    if (logical === selectedIndex) return;
    const physical =
      count > 1
        ? index < 0
          ? 0
          : index >= count
            ? count + 1
            : index + 1
        : logical;
    onMovingChange?.(true);
    list.current?.scrollToOffset({
      offset: physical * stride,
      animated: reduced === false,
    });
    if (reduced) {
      offset.set(physical * stride);
      settle(physical * stride);
    } else {
      if (dragEnd.current) clearTimeout(dragEnd.current);
      dragEnd.current = setTimeout(settle, 650);
    }
  };
  return (
    <View style={[styles.container, { width: screenWidth, marginLeft: -20 }]}>
      <Animated.FlatList
        ref={list}
        data={cards}
        horizontal
        keyExtractor={(card) => card.key}
        initialScrollIndex={selectedIndex + (count > 1 ? 1 : 0)}
        extraData={props}
        showsHorizontalScrollIndicator={false}
        scrollEnabled={count > 1}
        snapToInterval={stride}
        snapToAlignment="start"
        decelerationRate="fast"
        disableIntervalMomentum
        directionalLockEnabled
        bounces={false}
        nestedScrollEnabled
        removeClippedSubviews={false}
        style={{ width: screenWidth, height: height + 18 }}
        contentContainerStyle={{
          paddingLeft: inset,
          paddingRight: trailingInset,
          paddingTop: 6,
          paddingBottom: 12,
        }}
        ItemSeparatorComponent={() => <View style={{ width: 10 }} />}
        getItemLayout={(_, index) => ({
          length: stride,
          offset: stride * index,
          index,
        })}
        renderItem={({ item, index }) => (
          <CardFace
            {...props}
            card={item}
            width={width}
            height={height}
            index={index}
            stride={stride}
            offset={offset}
          />
        )}
        scrollEventThrottle={16}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          if (dragEnd.current) clearTimeout(dragEnd.current);
          onMovingChange?.(true);
        }}
        onScrollEndDrag={() => {
          dragEnd.current = setTimeout(settle, 150);
        }}
        onMomentumScrollBegin={() => {
          if (dragEnd.current) clearTimeout(dragEnd.current);
        }}
        onMomentumScrollEnd={(event) => {
          offset.set(event.nativeEvent.contentOffset.x);
          settle();
        }}
        onContentSizeChange={() => {
          const centered = (selectedIndex + (count > 1 ? 1 : 0)) * stride;
          offset.set(centered);
          list.current?.scrollToOffset({ offset: centered, animated: false });
        }}
      />
      {count > 1 && (
        <>
          <View style={styles.dots}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous account"
              onPress={() => select(selectedIndex - 1)}
              style={styles.selector}
            >
              <Ionicons
                name="chevron-back"
                size={18}
                color={props.theme.accent}
              />
            </Pressable>
            <ScrollView
              ref={indicators}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ width: indicatorWidth, flexGrow: 0, flexShrink: 0 }}
              contentContainerStyle={{ alignItems: "center" }}
              onContentSizeChange={() =>
                indicators.current?.scrollTo({
                  x: indicatorOffset,
                  animated: false,
                })
              }
            >
              {actualCards.map((card, index) => (
                <Pressable
                  key={card.selectionKey}
                  accessibilityRole="button"
                  accessibilityLabel={`Show ${card.account?.bankName || "TallySpends wallet"}, card ${index + 1} of ${count}`}
                  accessibilityState={{ selected: index === selectedIndex }}
                  onPress={() => select(index)}
                  style={styles.selector}
                >
                  <View
                    style={{
                      height: 5,
                      width: index === selectedIndex ? 15 : 5,
                      borderRadius: 3,
                      backgroundColor:
                        index === selectedIndex
                          ? props.theme.accent
                          : props.theme.border,
                    }}
                  />
                </Pressable>
              ))}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next account"
              onPress={() => select(selectedIndex + 1)}
              style={styles.selector}
            >
              <Ionicons
                name="chevron-forward"
                size={18}
                color={props.theme.accent}
              />
            </Pressable>
          </View>
          <Text
            style={{
              color: props.theme.textSecondary,
              textAlign: "center",
              fontSize: 11,
              marginBottom: 8,
            }}
          >
            Swipe left or right · {selectedIndex + 1} of {count}
          </Text>
        </>
      )}
      {(props.loading || props.error) && (
        <Pressable
          onPress={props.onRetry}
          disabled={props.loading}
          style={styles.status}
          accessibilityRole="button"
        >
          {props.loading ? (
            <ActivityIndicator size="small" color={props.theme.accent} />
          ) : null}
          <Text style={{ color: props.theme.textSecondary, fontSize: 11 }}>
            {props.loading ? "Refreshing linked accounts…" : props.error}
          </Text>
        </Pressable>
      )}
      {(props.walletLoading || props.walletError) && (
        <Pressable
          onPress={props.onRetryWallet}
          disabled={props.walletLoading}
          style={styles.status}
          accessibilityRole="button"
          accessibilityLabel={
            props.walletLoading ? "Refreshing wallet" : "Retry loading wallet"
          }
        >
          {props.walletLoading ? (
            <ActivityIndicator size="small" color={props.theme.accent} />
          ) : null}
          <Text style={{ color: props.theme.textSecondary, fontSize: 11 }}>
            {props.walletLoading
              ? "Refreshing wallet…"
              : `${props.walletError} Tap to retry.`}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 20 },
  card: {
    borderRadius: 19,
    borderWidth: 0.7,
    padding: 18,
    justifyContent: "space-between",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    overflow: "hidden",
  },
  pattern: { position: "absolute", top: 0, left: 0 },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 5, flex: 1 },
  brandName: {
    fontWeight: "700",
    fontSize: 15,
    flexShrink: 1,
    letterSpacing: -0.5,
  },
  logo: { width: 26, height: 26, borderRadius: 5, backgroundColor: "#FFFFFF" },
  link: { flexDirection: "row", gap: 5, alignItems: "center", minHeight: 30 },
  overview: { fontSize: 10, opacity: 0.8 },
  middle: { flexDirection: "row", alignItems: "center", gap: 12 },
  identifier: { fontSize: 11, letterSpacing: 1, opacity: 0.75 },
  amountRow: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  amountWrap: { flex: 1, minHeight: 44, justifyContent: "flex-end" },
  balanceLabel: {
    fontSize: 8,
    letterSpacing: 1.8,
    opacity: 0.6,
    marginBottom: 5,
  },
  amount: { fontWeight: "700", letterSpacing: -1.3 },
  currencyBadge: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 6,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  dots: {
    flexDirection: "row",
    flexWrap: "nowrap",
    justifyContent: "center",
    alignItems: "center",
    height: 44,
  },
  selector: {
    width: 36,
    height: 44,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  status: {
    minHeight: 26,
    flexDirection: "row",
    gap: 7,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
});
