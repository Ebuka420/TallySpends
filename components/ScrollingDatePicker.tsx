import { useMotionReduced } from "../src/motion/Motion";
import { selectionFeedback } from "../src/feedback/selection";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { changeDatePart, updateDateRange } from "../src/dates/selection";
import type { ThemePalette } from "../src/theme";

type Props = {
  visible: boolean; value: Date; title?: string; theme: ThemePalette;
  minimumDate?: Date; maximumDate?: Date;
  onChange: (date: Date) => void; onClose: () => void;
};

/** Each opening owns a draft; scrolling never commits until Done is pressed. */
export default function ScrollingDatePicker(props: Props) {
  return props.visible ? <DatePickerSession {...props} /> : null;
}

function DatePickerSession({ value, title = "Pick a date", theme, minimumDate, maximumDate, onChange, onClose }: Props) {
  const clamp = (date: Date) => minimumDate && date < minimumDate ? minimumDate : maximumDate && date > maximumDate ? maximumDate : date;
  const [draft, setDraft] = useState(() => clamp(Number.isFinite(value.getTime()) ? value : new Date()));
  useEffect(() => { Keyboard.dismiss(); }, []);
  const commit = (date: Date) => { if (date.getTime() !== value.getTime()) selectionFeedback(); onChange(clamp(date)); onClose(); };
  // Android owns its dialog and confirmation buttons; wrapping it in another
  // Modal leaves a second overlay behind after the native dialog is dismissed.
  if (Platform.OS === "android") return <DateTimePicker value={draft} mode="date" display="spinner"
    minimumDate={minimumDate} maximumDate={maximumDate}
    positiveButton={{ label: "Done", textColor: theme.accent }} negativeButton={{ label: "Cancel", textColor: theme.textSecondary }}
    onValueChange={(_event, date) => commit(date)} onDismiss={onClose} />;

  return <Modal transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
    <SafeAreaProvider>
      <View style={[s.overlay, { backgroundColor: theme.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Cancel date selection" onPress={onClose} />
        <SafeAreaView edges={["bottom", "left", "right"]} style={[s.sheet, { backgroundColor: theme.surface }]}>
          <View style={[s.header, { borderColor: theme.border }]}>
            <Pressable accessibilityRole="button" onPress={onClose} style={s.action}><Text style={{ color: theme.textSecondary }}>Cancel</Text></Pressable>
            <Text accessibilityRole="header" style={[s.title, { color: theme.textPrimary }]}>{title}</Text>
            <Pressable accessibilityRole="button" onPress={() => commit(draft)} style={s.action}><Text style={{ color: theme.accent, fontWeight: "700" }}>Done</Text></Pressable>
          </View>
          {Platform.OS === "ios" ? <DateTimePicker value={draft} mode="date" display="spinner"
            minimumDate={minimumDate} maximumDate={maximumDate} themeVariant={theme.mode}
            textColor={theme.textPrimary} accentColor={theme.accent}
            onValueChange={(_event, date) => { if (date.getTime() !== draft.getTime()) selectionFeedback(); setDraft(clamp(date)); }} />
            : <View style={s.wheels}>
              {(["day", "month", "year"] as const).map(part => {
                const firstYear = minimumDate?.getFullYear() ?? Math.min(1900, draft.getFullYear());
                const lastYear = maximumDate?.getFullYear() ?? Math.max(new Date().getFullYear() + 50, draft.getFullYear());
                const count = part === "day" ? new Date(draft.getFullYear(), draft.getMonth() + 1, 0).getDate() : part === "month" ? 12 : lastYear - firstYear + 1;
                const values = Array.from({ length: count }, (_, index) => part === "year" ? firstYear + index : part === "day" ? index + 1 : index);
                return <DateWheel key={part} label={part} values={values} theme={theme}
                  selected={part === "day" ? draft.getDate() : part === "month" ? draft.getMonth() : draft.getFullYear()}
                  text={number => part === "month" ? new Date(2000, number, 1).toLocaleDateString("en-NG", { month: "short" }) : String(number)}
                  onChange={number => setDraft(clamp(changeDatePart(draft, part, number)))} />;
              })}
            </View>}
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  </Modal>;
}

function DateWheel({ label, values, selected, text, onChange, theme }: {
  label: string; values: number[]; selected: number; text: (value: number) => string;
  onChange: (value: number) => void; theme: ThemePalette;
}) {
  const reduced = useMotionReduced();
  const scroll = useRef<ScrollViewInstance>(null);
  const index = Math.max(0, values.indexOf(selected));
  const interacting = useRef(false), lastTick = useRef(index);
  const align = () => scroll.current?.scrollTo({ y: index * 44, animated: false });
  useEffect(() => { if (!interacting.current) { align(); lastTick.current = index; } }, [index]);
  return <View style={{ flex: 1 }}>
    <Text style={{ color: theme.textSecondary, textAlign: "center", textTransform: "capitalize", marginBottom: 8 }}>{label}</Text>
    <View style={{ height: 132 }}>
      <View pointerEvents="none" style={[s.selection, { backgroundColor: theme.accentSoft }]} />
      <ScrollView ref={scroll} onLayout={align} showsVerticalScrollIndicator={false} snapToInterval={44} decelerationRate="fast"
        contentContainerStyle={{ paddingVertical: 44 }} scrollEventThrottle={32}
        onScrollBeginDrag={() => { interacting.current = true; }}
        onScrollEndDrag={event => onChange(values[Math.max(0, Math.min(values.length - 1, Math.round(event.nativeEvent.contentOffset.y / 44)))])}
        onScroll={event => { const next = Math.max(0, Math.min(values.length - 1, Math.round(event.nativeEvent.contentOffset.y / 44))); if (interacting.current && next !== lastTick.current) { lastTick.current = next; selectionFeedback(); } }}
        onMomentumScrollEnd={event => { interacting.current = false; onChange(values[Math.max(0, Math.min(values.length - 1, Math.round(event.nativeEvent.contentOffset.y / 44)))]); }}>
        {values.map(number => <Pressable key={number} accessibilityRole="button" accessibilityLabel={`${label} ${text(number)}`}
          accessibilityState={{ selected: number === selected }} onPress={() => { if (number !== selected) selectionFeedback(); interacting.current = true; onChange(number); scroll.current?.scrollTo({ y: values.indexOf(number) * 44, animated: !reduced }); }} style={s.wheelItem}>
          <Text style={{ color: number === selected ? theme.accent : theme.textSecondary, fontSize: 20, fontWeight: number === selected ? "700" : "400" }}>{text(number)}</Text>
        </Pressable>)}
      </ScrollView>
    </View>
  </View>;
}

export function ScrollingDateRange({ start, end, onChange, theme }: {
  start: Date; end: Date; onChange: (start: Date, end: Date) => void; theme: ThemePalette;
}) {
  const [edge, setEdge] = useState<"start" | "end" | null>(null);
  return <View style={[s.range, { backgroundColor: theme.surface, borderColor: theme.border }]}>
    <Text style={{ color: theme.textPrimary, fontWeight: "700" }}>Choose your date range</Text>
    {(["start", "end"] as const).map(item => <Pressable key={item} accessibilityRole="button" accessibilityLabel={`Select ${item} date`}
      onPress={() => setEdge(item)} style={[s.rangeField, { backgroundColor: theme.surfaceSoft }]}>
      <Ionicons name="calendar-outline" size={20} color={theme.accent} />
      <View style={{ flex: 1, gap: 4 }}><Text style={{ color: theme.textSecondary, fontSize: 12 }}>{item === "start" ? "From" : "To"}</Text>
        <Text style={{ color: theme.textPrimary, fontWeight: "600" }}>{(item === "start" ? start : end).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</Text></View>
      <Ionicons name="chevron-down" size={16} color={theme.accent} />
    </Pressable>)}
    <ScrollingDatePicker visible={edge !== null} value={edge === "end" ? end : start} title={edge === "end" ? "End date" : "Start date"} theme={theme}
      onClose={() => setEdge(null)} onChange={date => { const range = updateDateRange(start, end, edge ?? "start", date); onChange(range.start, range.end); }} />
  </View>;
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", padding: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { flex: 1, fontWeight: "700", textAlign: "center" },
  action: { minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center" },
  wheels: { flexDirection: "row", gap: 12, padding: 20 },
  wheelItem: { height: 44, alignItems: "center", justifyContent: "center" },
  selection: { position: "absolute", top: 44, left: 0, right: 0, height: 44, borderRadius: 10 },
  range: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 12, marginBottom: 24 },
  rangeField: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: 14, gap: 12, minHeight: 64 },
});
