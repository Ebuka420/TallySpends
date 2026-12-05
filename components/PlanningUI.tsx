import PlanningTabs from './PlanningTabs';
import { selectionFeedback } from '../src/feedback/selection';
import { MotionSwap } from '../src/motion/Motion';
import { frequencyNames, nextScheduleDate, type PlanFrequency } from '../src/budget/schedule';
import ScrollingDatePicker from "./ScrollingDatePicker";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import React, { useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { BudgetButton, BudgetCopy, ui } from "./BudgetUI";
import {
  localDate,
  money,
  type PlanActivity,
} from "../src/budget/ledger";
import { PersonRow, type PeopleDirectory } from "./BudgetPeople";
import { useRouter, type Href } from "expo-router";
import type { ThemePalette } from "../src/theme";
export { ParticipantsInput } from "./BudgetPeople";

export function PlanTip({ theme, title = "A little tip", text }: { theme: ThemePalette; title?: string; text: string }) {
  return <View style={{ flexDirection: "row", gap: 10, borderRadius: 17, padding: 15, marginTop: 8, backgroundColor: theme.accentSoft }}>
    <Ionicons name="bulb-outline" size={20} color={theme.accent} />
    <View style={{ flex: 1, gap: 4 }}><Text style={{ color: theme.textPrimary, fontSize: 12.5, fontWeight: "800" }}>{title}</Text><Text style={{ color: theme.textSecondary, fontSize: 11.5, lineHeight: 17 }}>{text}</Text></View>
  </View>;
}

export function AddAction({
  theme,
  onPress,
  label = "Add",
}: {
  theme: ThemePalette;
  onPress: () => void;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        minHeight: 42,
        flexDirection: "row",
        gap: 5,
        alignItems: "center",
        paddingHorizontal: 12,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: theme.accent,
      }}
    >
      <Ionicons name="add" size={19} color={theme.accent} />
      <Text style={{ fontSize: 12, fontWeight: "800", color: theme.accent }}>
        {label}
      </Text>
    </Pressable>
  );
}

export type BudgetFrequency = PlanFrequency;
export function BudgetSchedule({ theme, frequency, start, onChange, frequencies = ['once', 'monthly', 'weekly', 'biweekly'], note = 'Planning rhythm only. No automatic payments.' }: {
  theme: ThemePalette; frequency: PlanFrequency; start: string; onChange: (frequency: PlanFrequency, start: string) => void;
  frequencies?: PlanFrequency[]; note?: string;
}) {
  const [sheet, setSheet] = useState<'frequency' | 'day' | null>(null);
  const [draftFrequency, setDraftFrequency] = useState(frequency);
  const date = new Date(start + 'T12:00:00');
  const choose = (day: number) => { selectionFeedback(); onChange(draftFrequency, nextScheduleDate(draftFrequency, day)); setSheet(null); };
  return <View style={{ gap: 10, width: '100%' }}>
    <Pressable accessibilityRole="button" accessibilityLabel="Choose frequency" onPress={() => { setDraftFrequency(frequency); setSheet('frequency'); }} style={[ui.balancePill, { backgroundColor: theme.surfaceSoft, marginTop: 10 }]}>
      <Ionicons name="repeat-outline" size={17} color={theme.accent} /><MotionSwap identity={frequency}><Text style={{ color: theme.textPrimary, fontWeight: '600' }}>{frequencyNames[frequency]}</Text></MotionSwap><Ionicons name="chevron-down" size={15} color={theme.textSecondary} />
    </Pressable>
    {frequency === 'once' ? <BudgetDate theme={theme} label="Planned date" value={start} onChange={value => onChange(frequency, value)} /> :
      <Pressable accessibilityRole="button" accessibilityLabel="Choose planned day" onPress={() => { setDraftFrequency(frequency); setSheet('day'); }} style={[ui.balancePill, { backgroundColor: theme.surfaceSoft, marginTop: 0 }]}>
        <Ionicons name="time-outline" size={17} color={theme.accent} /><Text style={{ color: theme.textPrimary }}>{frequency === 'monthly' ? 'Day ' + date.getDate() : date.toLocaleDateString('en-NG', { weekday: 'long' })}</Text><Ionicons name="chevron-down" size={15} color={theme.textSecondary} />
      </Pressable>}
    <PlanningSheet visible={sheet !== null} theme={theme} title={sheet === 'frequency' ? 'Frequency:' : draftFrequency === 'monthly' ? 'Select day of month' : 'On which day?'} onClose={() => setSheet(null)}>
      {sheet === 'frequency' ? frequencies.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: value === frequency }} onPress={() => { selectionFeedback(); if (value === 'once') { onChange(value, start); setSheet(null); } else { setDraftFrequency(value); setSheet('day'); } }} style={[ui.row, { minHeight: 52, borderBottomWidth: 1, borderColor: theme.border }]}>
        <Text style={{ flex: 1, color: theme.textPrimary, fontSize: 15 }}>{frequencyNames[value]}</Text><Ionicons name={value === frequency ? 'radio-button-on' : 'radio-button-off'} size={22} color={value === frequency ? theme.accent : theme.textSecondary} />
      </Pressable>) : draftFrequency === 'monthly' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
        {Array.from({ length: 31 }, (_, index) => index + 1).map(day => <Pressable key={day} accessibilityRole="button" accessibilityLabel={'Day ' + day} accessibilityState={{ selected: day === date.getDate() && frequency === 'monthly' }} onPress={() => choose(day)} style={{ width: '23%', minHeight: 46, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: day === date.getDate() && frequency === 'monthly' ? theme.accent : theme.surfaceSoft }}>
          <Text style={{ color: day === date.getDate() && frequency === 'monthly' ? theme.onAccent : theme.textPrimary, fontWeight: '600' }}>{day}{day > 10 && day < 14 ? 'th' : day % 10 === 1 ? 'st' : day % 10 === 2 ? 'nd' : day % 10 === 3 ? 'rd' : 'th'}</Text>
        </Pressable>)}
      </View> : [1, 2, 3, 4, 5, 6, 0].map(day => <Pressable key={day} accessibilityRole="radio" accessibilityState={{ checked: date.getDay() === day && frequency === draftFrequency }} onPress={() => choose(day)} style={[ui.row, { minHeight: 48, borderBottomWidth: 1, borderColor: theme.border }]}>
        <Text style={{ flex: 1, color: theme.textPrimary, fontSize: 15 }}>{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day]}</Text><Ionicons name={date.getDay() === day && frequency === draftFrequency ? 'radio-button-on' : 'radio-button-off'} color={theme.accent} size={22} />
      </Pressable>)}
      {sheet === 'day' && <BudgetButton secondary theme={theme} title="Back to frequency" onPress={() => setSheet('frequency')} />}
      <BudgetCopy theme={theme}>{note}</BudgetCopy>
    </PlanningSheet>
  </View>;
}
export function PlanningSheet({
  visible,
  title,
  theme,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  theme: ThemePalette;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[ui.overlay, { paddingTop: insets.top }]}
      >
        <BlurView
          intensity={22}
          tint={theme.mode}
          style={{ position: "absolute", inset: 0 }}
        />
        <Pressable
          accessibilityLabel="Close sheet"
          onPress={onClose}
          style={{ position: "absolute", inset: 0 }}
        />
        <View
          accessibilityViewIsModal
          style={[
            ui.sheet,
            { backgroundColor: theme.surface, paddingBottom: Math.max(22, insets.bottom + 12) },
          ]}
        >
            <View style={ui.handle} />
            <View style={ui.row}>
              <Text style={[ui.heading, { flex: 1, color: theme.textPrimary }]}>
                {title}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={onClose}
                style={ui.back}
              >
                <Ionicons name="close" size={22} color={theme.textPrimary} />
              </Pressable>
            </View>
          <ScrollView
            style={{ flexShrink: 1 }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 14, paddingTop: 14 }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
/** All date fields share the scrolling date picker. */
export function BudgetDate({
  label,
  value,
  onChange,
  theme,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  theme: ThemePalette;
}) {
  const [open, setOpen] = useState(false);
  const date = new Date(value + "T12:00:00");
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        onPress={() => {
          setOpen(true);
        }}
        style={[
          ui.input,
          ui.row,
          {
            borderColor: theme.border,
            borderRadius: 30,
            backgroundColor: theme.surfaceSoft,
          },
        ]}
      >
        <Ionicons name="calendar-outline" size={18} color={theme.accent} />
        <Text style={{ flex: 1, color: theme.textPrimary }}>
          {label} ·{" "}
          {new Date(`${value}T12:00:00`).toLocaleDateString("en-NG", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </Text>
        <Ionicons name="chevron-down" size={16} color={theme.textSecondary} />
      </Pressable>
      <ScrollingDatePicker visible={open} value={date} title={label} theme={theme}
        onChange={selected => onChange(localDate(selected))} onClose={() => setOpen(false)} />
    </>
  );
}
export function usePlanAction() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<unknown>, onSuccess?: () => void) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
      onSuccess?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export function PlanTabs({
  values,
  selected,
  onChange,
  theme,
}: {
  values: string[];
  selected: string;
  onChange: (value: string) => void;
  theme: ThemePalette;
}) {
  return <PlanningTabs theme={theme} values={values} selected={selected} onChange={onChange} />;
}
export function PlanProgress({
  current,
  target,
  theme,
}: {
  current: number;
  target: number;
  theme: ThemePalette;
}) {
  const percent =
    target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return (
    <View style={{ gap: 8 }}>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        style={{
          height: 6,
          borderRadius: 5,
          overflow: "hidden",
          backgroundColor: theme.surfaceSoft,
        }}
      >
        <View
          style={{
            height: 6,
            width: `${percent}%`,
            backgroundColor: theme.accent,
          }}
        />
      </View>
      <BudgetCopy theme={theme}>{percent}% funded</BudgetCopy>
    </View>
  );
}
export function Disclosure({
  title,
  detail,
  theme,
  children,
  initiallyOpen = false,
}: {
  title: string;
  detail?: string;
  theme: ThemePalette;
  children: React.ReactNode;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View
      style={{ borderTopWidth: 1, borderColor: theme.border, paddingTop: 4 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={[ui.row, { paddingVertical: 15 }]}
      >
        <View style={{ flex: 1, gap: 3 }}>
          <Text
            style={{
              color: theme.textPrimary,
              fontWeight: "700",
              fontSize: 14,
            }}
          >
            {title}
          </Text>
          {detail && (
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              {detail}
            </Text>
          )}
        </View>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={17}
          color={theme.textSecondary}
        />
      </Pressable>
      {open && <View style={{ gap: 12, paddingBottom: 12 }}>{children}</View>}
    </View>
  );
}
export function ActionNotice({
  message,
  theme,
  destination,
  label,
}: {
  message: string;
  theme: ThemePalette;
  destination: Href;
  label: string;
}) {
  const router = useRouter();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        ui.row,
        {
          gap: 10,
          padding: 14,
          borderRadius: 16,
          backgroundColor: theme.accentSoft,
        },
      ]}
    >
      <Ionicons
        name="checkmark-circle-outline"
        color={theme.accent}
        size={22}
      />
      <Text
        style={{
          flex: 1,
          color: theme.textPrimary,
          fontSize: 13,
          lineHeight: 19,
        }}
      >
        {message}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Back to ${label}`}
        onPress={() => router.dismissTo(destination)}
        style={{ padding: 9 }}
      >
        <Text style={{ color: theme.accent, fontWeight: "800", fontSize: 13 }}>
          Done
        </Text>
      </Pressable>
    </View>
  );
}
export function PlanHistory({
  activity,
  theme,
  directory,
}: {
  activity: PlanActivity[];
  theme: ThemePalette;
  directory?: PeopleDirectory;
}) {
  const [all, setAll] = useState(false);
  const records = [...activity].reverse();
  return (
    <Disclosure
      title="Activity"
      detail={`${activity.length} saved records`}
      theme={theme}
    >
      {records.slice(0, all ? undefined : 6).map((item, index) => (
        <View
          key={`${item.id}-${index}`}
          style={{
            gap: 7,
            paddingBottom: 14,
            borderBottomWidth: 1,
            borderColor: theme.border,
          }}
        >
          {directory ? (
            <PersonRow
              person={directory.resolve(item.tag)}
              theme={theme}
              detail={new Date(item.date).toLocaleDateString("en-NG")}
              trailing={
                item.amount > 0 ? (
                  <Text
                    style={{
                      color: theme.textPrimary,
                      fontWeight: "600",
                      fontSize: 12,
                    }}
                  >
                    {money(item.amount)}
                  </Text>
                ) : undefined
              }
            />
          ) : (
            <BudgetCopy theme={theme}>
              {new Date(item.date).toLocaleDateString("en-NG")}
              {item.amount > 0 ? ` · ${money(item.amount)}` : ""}
            </BudgetCopy>
          )}
          <BudgetCopy theme={theme}>{item.note}</BudgetCopy>
        </View>
      ))}
      {records.length > 6 && (
        <BudgetButton
          secondary
          theme={theme}
          title={all ? "Show less" : "Show all activity"}
          onPress={() => setAll(!all)}
        />
      )}
    </Disclosure>
  );
}

