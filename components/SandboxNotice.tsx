import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import type { ThemePalette } from "../src/theme";

export default function SandboxNotice({ theme, bank = false }: { theme: ThemePalette; bank?: boolean }) {
  return <View style={{ alignSelf: "stretch", flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14, borderRadius: 14, backgroundColor: theme.surfaceSoft }}>
    <Ionicons name="flask-outline" size={18} color={theme.accent} />
    <View style={{ flex: 1, gap: 3 }}>
      <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: "700" }}>Sandbox</Text>
      <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 18 }}>
        {bank ? "Sample bank accounts and balances. Use Mono’s test bank details." : "Test wallet and payments. No real money is moved."}
      </Text>
    </View>
  </View>;
}
