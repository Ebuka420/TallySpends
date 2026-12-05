import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import {
    AppState,
    ScrollView,
    StyleSheet,
    Text,
    View,
    useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MotionPressable, useMotionReduced } from "../src/motion/Motion";
import type { ThemeId, ThemeMode, ThemePalette } from "../src/theme";

export type HomeCard = {
  id: string;
  title: string;
  text: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
};

export type HomeCarouselEmptyState = {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

/** Smart Insights, Ajo and savings share the exact same visual component. */
export function HomeCarousel({
  title,
  link,
  onViewAll,
  cards,
  emptyState,
  theme,
  themeMode,
  cardPalette,
  cardColors,
  interval = 5000,
}: {
  title: string;
  link: string;
  onViewAll: () => void;
  cards: HomeCard[];
  /** Optional empty-state descriptor shown when cards is empty. */
  emptyState?: HomeCarouselEmptyState;
  theme: ThemePalette;
  themeMode: ThemeMode;
  themePreference: ThemeId;
  cardPalette?: ThemePalette;
  cardColors?: { background: string; iconBackground: string };
  interval?: number;
}) {
  const cardTheme = cardPalette ?? theme;
  const reduced = useMotionReduced();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    return () => sub.remove();
  }, []);
  const { width } = useWindowDimensions();
  const safeArea = useSafeAreaInsets();

  // Available horizontal space inside the dashboard's 20px horizontal padding.
  const availableWidth = width - safeArea.left - safeArea.right - 40;

  const isSingle = cards.length === 1;
  const isMulti = cards.length > 1;

  // Single card: fill available width. Multi-card: cap at 306 and show peek.
  const cardWidth = isSingle
    ? availableWidth
    : Math.min(306, availableWidth - 32); // 32px leaves room for the neighbouring peek
  const stride = cardWidth + 12;

  const [index, setIndex] = useState(0);
  const scroll = useRef<ScrollViewInstance | null>(null);
  const pausedUntil = useRef(0);
  const position = Math.min(index, Math.max(0, cards.length - 1));

  useEffect(() => {
    if (!isMulti || reduced || !focused || !active) return;
    const timer = setInterval(() => {
      if (Date.now() >= pausedUntil.current)
        setIndex((value) => (value + 1) % cards.length);
    }, interval);
    return () => clearInterval(timer);
  }, [cards.length, interval, reduced, focused, active, isMulti]);

  useEffect(() => {
    scroll.current?.scrollTo({
      x: position * stride,
      animated: reduced === false,
    });
  }, [position, stride, reduced]);

  const renderCard = (card: HomeCard, overrideWidth?: number) => (
    <MotionPressable
      key={card.id}
      accessibilityRole="button"
      onPress={card.onPress}
      style={[
        s.card,
        {
          width: overrideWidth ?? cardWidth,
          backgroundColor: cardColors?.background ?? (
            themeMode === "dark"
              ? cardTheme.surface
              : cardTheme.accentSoft),
          borderWidth: themeMode === "dark" ? 1 : 0,
          borderColor: cardTheme.border,
        },
      ]}
    >
      <View
        style={[
          s.icon,
          {
            backgroundColor: cardColors?.iconBackground ?? (
              themeMode === "dark" ? cardTheme.surfaceSoft : cardTheme.surface),
          },
        ]}
      >
        <Ionicons
          name={card.icon}
          size={18}
          color={cardTheme.accent}
        />
      </View>
      <View style={s.copy}>
        <Text
          numberOfLines={2}
          style={[s.title, { color: cardTheme.textPrimary }]}
        >
          {card.title}
        </Text>
        <Text
          numberOfLines={3}
          style={[s.text, { color: cardTheme.textSecondary }]}
        >
          {card.text}
        </Text>
      </View>
      <Ionicons
        name="chevron-forward"
        size={16}
        color={cardTheme.accentSecondary}
        style={{ alignSelf: "center" }}
      />
    </MotionPressable>
  );

  return (
    <View>
      <View style={s.header}>
        <Text style={[s.heading, { color: theme.textPrimary }]}>{title}</Text>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel={`${link}: ${title}`}
          onPress={onViewAll}
          hitSlop={10}
        >
          <Text style={[s.link, { color: theme.accentSecondary }]}>{link}</Text>
        </MotionPressable>
      </View>

      {/* Zero items — meaningful empty-state card */}
      {cards.length === 0 && emptyState && (
        <View
          style={[
            s.emptyCard,
            {
              backgroundColor:
                themeMode === "dark" ? cardTheme.surface : cardTheme.accentSoft,
              borderWidth: themeMode === "dark" ? 1 : 0,
              borderColor: cardTheme.border,
            },
          ]}
        >
          <View
            style={[
              s.emptyIconBox,
              {
                backgroundColor:
                  themeMode === "dark"
                    ? cardTheme.surfaceSoft
                    : cardTheme.surface,
              },
            ]}
          >
            <Ionicons
              name={emptyState.icon}
              size={20}
              color={cardTheme.accent}
            />
          </View>
          <View style={s.emptyCopy}>
            <Text style={[s.emptyTitle, { color: cardTheme.textPrimary }]}>
              {emptyState.title}
            </Text>
            <Text style={[s.emptyText, { color: cardTheme.textSecondary }]}>
              {emptyState.message}
            </Text>
          </View>
          {emptyState.actionLabel && emptyState.onAction && (
            <MotionPressable
              accessibilityRole="button"
              onPress={emptyState.onAction}
              style={s.emptyAction}
            >
              <Text style={[s.emptyActionLabel, { color: cardTheme.accent }]}>
                {emptyState.actionLabel}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={14}
                color={cardTheme.accent}
              />
            </MotionPressable>
          )}
        </View>
      )}

      {/* Single item — full-width, no scroll */}
      {isSingle && renderCard(cards[0], availableWidth)}

      {/* Multiple items — horizontal carousel with peek */}
      {isMulti && (
        <ScrollView
          ref={scroll}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={stride}
          decelerationRate="fast"
          contentContainerStyle={{ gap: 12 }}
          onScrollBeginDrag={() => {
            pausedUntil.current = Date.now() + 10000;
          }}
          onMomentumScrollEnd={({ nativeEvent }) =>
            setIndex(
              Math.max(
                0,
                Math.min(
                  cards.length - 1,
                  Math.round(nativeEvent.contentOffset.x / stride),
                ),
              ),
            )
          }
        >
          {cards.map((card) => renderCard(card))}
          {/* Trailing spacer so the last card can fully snap into view */}
          <View style={{ width: availableWidth - cardWidth }} />
        </ScrollView>
      )}

      {/* Pagination dots — only when multiple cards */}
      {isMulti && (
        <View
          style={s.dots}
          accessibilityLabel={`Card ${position + 1} of ${cards.length}`}
        >
          {cards.map((card, i) => (
            <MotionPressable
              key={card.id}
              accessibilityRole="button"
              accessibilityLabel={`Show ${card.title}`}
              accessibilityState={{ selected: i === position }}
              hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }}
              onPress={() => {
                pausedUntil.current = Date.now() + 10000;
                setIndex(i);
              }}
              style={{
                height: 5,
                width: i === position ? 16 : 5,
                borderRadius: 3,
                backgroundColor: i === position ? theme.accent : theme.border,
              }}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
    marginTop: 23,
  },
  heading: { fontSize: 18, fontWeight: "700", letterSpacing: -0.35 },
  link: { fontSize: 12, fontWeight: "600" },
  card: { borderRadius: 21, flexDirection: "row", minHeight: 122, padding: 16 },
  icon: {
    alignItems: "center",
    borderRadius: 14,
    height: 42,
    justifyContent: "center",
    marginRight: 12,
    width: 42,
  },
  copy: { flex: 1, paddingRight: 5 },
  title: { fontSize: 14, fontWeight: "700", marginTop: 2 },
  text: { fontSize: 12, lineHeight: 17, marginTop: 6 },
  dots: {
    alignItems: "center",
    flexDirection: "row",
    gap: 5,
    justifyContent: "center",
    marginTop: 13,
  },
  // Empty-state card — full-width, same visual language as a regular card
  emptyCard: {
    borderRadius: 21,
    flexDirection: "row",
    minHeight: 100,
    padding: 16,
    alignItems: "center",
  },
  emptyIconBox: {
    alignItems: "center",
    borderRadius: 14,
    height: 42,
    justifyContent: "center",
    marginRight: 12,
    width: 42,
    flexShrink: 0,
  },
  emptyCopy: { flex: 1, paddingRight: 5 },
  emptyTitle: { fontSize: 13, fontWeight: "700" },
  emptyText: { fontSize: 12, lineHeight: 17, marginTop: 4, opacity: 0.75 },
  emptyAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginLeft: 4,
  },
  emptyActionLabel: { fontSize: 12, fontWeight: "600" },
});
