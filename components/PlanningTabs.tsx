import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSlidingSelection } from '../src/navigation/useSlidingSelection';
import type { ThemePalette } from '../src/theme';

export default function PlanningTabs({ theme, values, selected, onChange }: { theme: ThemePalette; values: string[]; selected: string; onChange: (value: string) => void }) {
  const [width, setWidth] = useState(0), index = Math.max(0, values.indexOf(selected));
  const segment = Math.max(0, width - 10) / Math.max(1, values.length);
  const { position, panHandlers, select } = useSlidingSelection(index, values.length, segment, next => { if (next !== index) onChange(values[next]); });
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * segment }] }));
  return <View {...panHandlers} accessibilityRole="tablist" onLayout={event => setWidth(event.nativeEvent.layout.width)}
    style={{ flexDirection: 'row', borderRadius: 999, padding: 4, borderWidth: 1, backgroundColor: theme.surfaceSoft, borderColor: theme.border, overflow: 'hidden' }}>
    {segment > 0 && <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 4, bottom: 4, left: 4, width: segment, borderRadius: 999, backgroundColor: theme.surface }, indicator]} />}
    {values.map((value, i) => <Pressable key={value} accessibilityRole="tab" accessibilityLabel={value} accessibilityHint="Tap or swipe across to switch" accessibilityState={{ selected: selected === value }}
      onPress={() => select(i)} style={{ flex: 1, minHeight: 44, paddingVertical: 12, paddingHorizontal: 8, justifyContent: 'center', borderRadius: 999 }}>
      <Text style={{ color: selected === value ? theme.accent : theme.textSecondary, fontSize: 12, fontWeight: selected === value ? '700' : '500', textAlign: 'center', textTransform: 'capitalize' }}>{value}</Text>
    </Pressable>)}
  </View>;
}
