import { useCallback, useEffect, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { changeDatePart } from "../../src/dates/selection";
import { selectionFeedback } from "../../src/feedback/selection";
import { ONBOARDING_THEME as theme } from "../../src/onboarding/brand";

const ROW = 48;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function WheelValue({ index, offset, label }: { index: number; offset: SharedValue<number>; label: string }) {
  const style = useAnimatedStyle(() => {
    const distance = Math.abs(offset.value / ROW - index);
    return { opacity: interpolate(distance, [0, 1, 2, 3], [1, .45, .18, .05], Extrapolation.CLAMP), transform: [{ scale: interpolate(distance, [0, 1, 2], [1, .78, .6], Extrapolation.CLAMP) }] };
  });
  return <Animated.Text numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false} style={[s.number, style]}>{label}</Animated.Text>;
}
function Wheel({ label, values, selected, format = String, onChange, onScrolling, disabled }: {
  label: string; values: number[]; selected: number; format?: (value: number) => string; onChange: (value: number) => void;
  onScrolling: (label: string, moving: boolean) => void; disabled: boolean;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const index = Math.max(0, values.indexOf(selected));
  const offset = useSharedValue(index * ROW);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearSettle = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
  }, []);
  const align = useCallback(() => {
    clearSettle();
    onScrolling(label, false);
    scroll.current?.scrollTo({ y: index * ROW, animated: false });
    offset.set(index * ROW);
  }, [clearSettle, index, offset, label, onScrolling]);
  useEffect(() => {
    align();
    return clearSettle;
  }, [align, clearSettle, values.length]);
  const choose = (value: number) => {
    if (disabled) return;
    clearSettle();
    onScrolling(label, false);
    if (value !== selected) selectionFeedback();
    onChange(value);
    scroll.current?.scrollTo({ y: values.indexOf(value) * ROW, animated: false });
  };
  const settle = (y: number) => {
    clearSettle();
    onScrolling(label, false);
    const nearest = Math.max(0, Math.min(values.length - 1, Math.round(y / ROW)));
    if (nearest !== index) choose(values[nearest]);
    else if (Math.abs(y - nearest * ROW) > .5) align();
  };
  return <View style={[s.column, label === "Year" && { flex: 1.25 }]}>
    <Text style={s.label}>{label}</Text>
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: format(selected), min: values[0], max: values[values.length - 1], now: selected }}
      accessibilityState={{ disabled }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={event => choose(values[Math.max(0, Math.min(values.length - 1, index + (event.nativeEvent.actionName === "increment" ? 1 : -1)))])}>
      <ScrollView ref={scroll} onLayout={align} style={s.wheel} contentContainerStyle={s.wheelContent} showsVerticalScrollIndicator={false}
        nestedScrollEnabled scrollEnabled={!disabled} snapToInterval={ROW} decelerationRate="fast" bounces={false} scrollEventThrottle={16}
        onScrollBeginDrag={clearSettle}
        onScroll={event => {
          const y = event.nativeEvent.contentOffset.y;
          offset.set(y);
          onScrolling(label, Math.abs(y - index * ROW) > .5);
          // Mouse wheels and short drags may never emit a momentum-end event.
          clearSettle();
          settleTimer.current = setTimeout(() => settle(y), 140);
        }}
        onMomentumScrollEnd={event => settle(event.nativeEvent.contentOffset.y)}>
        {values.map((value, i) => <Pressable key={value} accessible={false} disabled={disabled} onPress={() => choose(value)} style={s.row}>
          <WheelValue index={i} offset={offset} label={format(value)} />
        </Pressable>)}
      </ScrollView>
    </View>
  </View>;
}

export default function BirthDatePicker({ value, onChange, onScrollingChange, disabled = false }: {
  value: Date; onChange: (update: (current: Date) => Date) => void; onScrollingChange: (moving: boolean) => void; disabled?: boolean;
}) {
  const movingWheels = useRef(new Set<string>());
  const onScrolling = useCallback((label: string, moving: boolean) => {
    const wheels = movingWheels.current;
    if (moving === wheels.has(label)) return;
    if (moving) wheels.add(label);
    else wheels.delete(label);
    onScrollingChange(wheels.size > 0);
  }, [onScrollingChange]);
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const year = value.getFullYear();
  const month = value.getMonth();
  const lastMonth = year === today.getFullYear() ? today.getMonth() : 11;
  const lastDay = year === today.getFullYear() && month === today.getMonth() ? today.getDate() : new Date(year, month + 1, 0).getDate();
  const change = (part: "day" | "month" | "year", next: number) => {
    onChange(current => {
      const candidate = changeDatePart(current, part, next);
      return candidate > today ? today : candidate;
    });
  };
  return <View>
    <View style={s.wheels}>
      <View pointerEvents="none" style={s.selection} />
      <Wheel onScrolling={onScrolling} label="Day" values={Array.from({ length: lastDay }, (_, i) => i + 1)} selected={value.getDate()} onChange={day => change("day", day)} disabled={disabled} />
      <Wheel onScrolling={onScrolling} label="Month" values={Array.from({ length: lastMonth + 1 }, (_, i) => i)} selected={month} format={month => MONTHS[month]} onChange={month => change("month", month)} disabled={disabled} />
      <Wheel onScrolling={onScrolling} label="Year" values={Array.from({ length: today.getFullYear() - 1900 + 1 }, (_, i) => 1900 + i)} selected={year} onChange={year => change("year", year)} disabled={disabled} />
    </View>
    <Text accessibilityLiveRegion="polite" style={s.date}>{value.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}</Text>
  </View>;
}
const s = StyleSheet.create({
  wheels: { flexDirection: "row", gap: 6, position: "relative" },
  column: { flex: 1, minWidth: 0 },
  label: { color: theme.textSecondary, fontSize: 10, textTransform: "uppercase", letterSpacing: 1.5, textAlign: "center", height: 28 },
  wheel: { height: ROW * 5 }, wheelContent: { paddingVertical: ROW * 2 },
  row: { height: ROW, alignItems: "center", justifyContent: "center" },
  number: { color: theme.accent, fontSize: 30, fontWeight: "600", letterSpacing: -.8, fontVariant: ["tabular-nums"] },
  selection: { position: "absolute", top: 28 + ROW * 2, height: ROW, left: 0, right: 0, borderTopWidth: 1, borderBottomWidth: 1, borderColor: theme.border },
  date: { color: theme.textSecondary, fontSize: 12, textAlign: "center", marginTop: 22 },
});
