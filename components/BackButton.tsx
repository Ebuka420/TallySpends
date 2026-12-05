import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import { Pressable } from "react-native";

export default function BackButton({ color, fallback = "/(tabs)", onPress, disabled = false }: {
  color: string;
  fallback?: Href;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const router = useRouter();
  return <Pressable accessibilityRole="button" accessibilityLabel="Go back"
    accessibilityState={{ disabled }} disabled={disabled}
    onPress={onPress ?? (() => router.canGoBack() ? router.back() : router.replace(fallback))}
    style={({ pressed }) => ({ width: 44, minHeight: 44, flexShrink: 0, justifyContent: "center", alignItems: "center", opacity: disabled ? .4 : pressed ? .55 : 1 })}>
    <Ionicons name="chevron-back" size={24} color={color} />
  </Pressable>;
}
