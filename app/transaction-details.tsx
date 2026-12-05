import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import { Alert, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ReceiptCard } from "../components/ReceiptCard";
import { useReceiptShare } from "../components/useReceiptShare";
import { BudgetButton, BudgetLoading } from "../components/BudgetUI";
import { canEditManualTransaction, ManualSaveError } from "../src/transactions/manual";
import { useAppStore } from "../src/store";

export default function TransactionDetailsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { transactions, theme, transactionFeedState, transactionFeedError, refreshTransactions, deleteTransaction } = useAppStore();
  useFocusEffect(useCallback(() => { void refreshTransactions(false).catch(() => {}); }, [refreshTransactions]));
  const [deleting, setDeleting] = useState(false), [uncertain, setUncertain] = useState(false);
  const deletionLock = useRef(false);
  const remove = () => Alert.alert("Delete this record?", "This removes the manual entry from your tracker. It does not reverse a payment or move wallet money.", [
    { text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: async () => {
      if (!id || deletionLock.current || uncertain) return;
      deletionLock.current = true; setDeleting(true);
      try { await deleteTransaction(id); router.replace("/transaction-history"); }
      catch (error) { if (error instanceof ManualSaveError && error.uncertain) setUncertain(true); Alert.alert("Deletion not confirmed", error instanceof Error ? error.message : "Refresh your history to check."); }
      finally { deletionLock.current = false; setDeleting(false); }
    } },
  ]);
  const transaction = transactions.find(tx => tx.id === id);
  const { receiptRef, sharing, share } = useReceiptShare();
  const back = () => router.canGoBack() ? router.back() : router.replace("/(tabs)");
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 12, gap: 12 }}>
      <TouchableOpacity accessibilityLabel="Go back" onPress={back} style={{ padding: 10, borderRadius: 14, backgroundColor: theme.surface }}><Ionicons name="chevron-back" size={22} color={theme.textPrimary} /></TouchableOpacity>
      <Text style={{ flex: 1, color: theme.textPrimary, fontSize: 19, fontWeight: "800" }}>Transaction receipt</Text>
    </View>
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16, width: "100%", maxWidth: 520, alignSelf: "center" }}>
      {!transaction && transactionFeedState !== 'ready' ? <BudgetLoading theme={theme} error={transactionFeedError} retry={() => refreshTransactions(true)} /> : transaction ? <ReceiptCard ref={receiptRef} transaction={transaction} theme={theme} /> : <View style={{ paddingVertical: 50, alignItems: "center", gap: 15 }}><Ionicons name="receipt-outline" size={38} color={theme.accent} /><Text style={{ color: theme.textPrimary, fontWeight: "700" }}>Receipt unavailable</Text><Text style={{ color: theme.textSecondary }}>This transaction could not be found in your account history.</Text><BudgetButton theme={theme} title="View history" onPress={() => router.replace("/transaction-history")} /></View>}
      {transaction && canEditManualTransaction(transaction) && <>
        <BudgetButton theme={theme} title="Edit record" secondary disabled={deleting || uncertain} onPress={() => router.push({ pathname: "/edit-transaction" as never, params: { id: transaction.id } })} />
        <BudgetButton theme={theme} title={deleting ? "Deleting?" : "Delete record"} secondary disabled={deleting || uncertain} onPress={remove} />
        {uncertain && <Text style={{ color: theme.textSecondary }}>The result is unknown. Reopen history to check the current record before making another change.</Text>}
      </>}
    </ScrollView>
    {transaction && <View style={{ padding: 20, gap: 4 }}><BudgetButton theme={theme} title={sharing ? "Sharing..." : "Share receipt"} disabled={sharing} onPress={share} /><BudgetButton theme={theme} title="Done" secondary onPress={back} /></View>}
  </SafeAreaView>;
}
