import React, { useEffect, useMemo, useState } from "react";
import { Text, TextInput, View, Alert, TouchableOpacity, ScrollView, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { BudgetButton, BudgetCard, BudgetCopy, BudgetFrame } from "./BudgetUI";
import { useAppStore } from "../src/store";
import { useWallet } from "../src/wallet/hooks";
import { useWalletPayment } from "../src/wallet/usePayment";
import { amountKobo, walletApi, type BankItem } from "../src/wallet/api";
import { useAccountName } from "../src/wallet/useAccountName";
import { paymentUnresolved } from "../src/wallet/payments";
import type { ThemePalette } from "../src/theme";
import SandboxNotice from "./SandboxNotice";

export const walletMoney = (naira: number) =>
  "₦" + naira.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function WalletInput({
  label,
  value,
  onChange,
  theme,
  numeric,
  maxLength,
  editable = true,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  theme: ThemePalette;
  numeric?: boolean;
  maxLength?: number;
  editable?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: theme.textSecondary }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        editable={editable}
        maxLength={maxLength}
        keyboardType={numeric ? "decimal-pad" : "default"}
        autoCapitalize="none"
        style={{
          color: theme.textPrimary,
          backgroundColor: theme.surface,
          borderColor: theme.border,
          borderWidth: 1,
          borderRadius: 14,
          padding: 16,
        }}
      />
    </View>
  );
}

export function PaymentStatus({
  flow,
  theme,
}: {
  flow: ReturnType<typeof useWalletPayment>;
  theme: ThemePalette;
}) {
  const p = flow.payment;
  return (
    <>
      {flow.error && <BudgetCopy theme={theme} error>{flow.error}</BudgetCopy>}
      {p && (
        <BudgetCard theme={theme}>
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: theme.textPrimary, fontSize: 20, fontWeight: "700" }}
          >
            {p.state === "unknown"
              ? "Payment not yet confirmed"
              : p.state === "ready"
                ? "Payment ready to retry"
                : p.state === "Rejected"
                  ? "Payment not sent"
                  : p.state === "Failed"
                    ? "Transfer failed — funds returned"
                    : p.state === "Pending"
                      ? "Transfer pending"
                      : "Payment completed"}
          </Text>
          <BudgetCopy theme={theme}>
            {walletMoney(p.draft.amountKobo / 100)} ·{" "}
            {p.receipt?.recipientName ||
              (p.draft.kind === "user" ? p.draft.paymentId : p.draft.accountNumber)}
          </BudgetCopy>
          <Text selectable style={{ color: theme.textSecondary }}>
            Reference: {p.receipt?.reference || p.key}
          </Text>
          {p.error && <BudgetCopy theme={theme} error>{p.error}</BudgetCopy>}
          {p.receipt?.status === "InsufficientFunds" && (
            <BudgetCopy theme={theme} error>Insufficient wallet balance.</BudgetCopy>
          )}
          {p.receipt?.status === "RecipientNotVerified" && (
            <BudgetCopy theme={theme} error>
              The bank could not verify this recipient. Check the account details.
            </BudgetCopy>
          )}
          {paymentUnresolved(p) && (
            <>
              <BudgetCopy theme={theme}>
                Keep this payment reference until the result is confirmed. Retrying uses the same payment details.
              </BudgetCopy>
              {p.draft.kind === "bank" && p.state !== "ready" && (
                <BudgetButton
                  theme={theme}
                  title={flow.busy ? "Checking…" : "Check status"}
                  disabled={flow.busy}
                  onPress={() => void flow.check()}
                />
              )}
              {p.state !== "Pending" && (
                <BudgetButton
                  theme={theme}
                  title={flow.busy ? "Please wait…" : "Retry saved payment"}
                  disabled={flow.busy}
                  onPress={() => void flow.retry()}
                />
              )}
            </>
          )}
        </BudgetCard>
      )}
    </>
  );
}

export function WalletScreen({ mode = "overview" }: { mode?: "overview" | "deposit" | "history" }) {
  const { theme } = useAppStore();
  const router = useRouter();
  const wallet = useWallet();

  return (
    <BudgetFrame
      title={
        mode === "history"
          ? "Wallet history"
          : mode === "deposit"
            ? "Fund your wallet"
            : "Your wallet"
      }
      theme={theme}
    >
      <View style={{ padding: 22, borderRadius: 24, backgroundColor: theme.hero, gap: 22 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Text style={{ color: theme.heroMuted, fontSize: 13 }}>Available balance</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh wallet" disabled={wallet.loading}
            onPress={() => void wallet.reload().catch(() => {})}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: theme.heroEnd }}>
            {wallet.loading ? <ActivityIndicator color={theme.onHero} /> : <Ionicons name="refresh-outline" size={20} color={theme.onHero} />}
          </TouchableOpacity>
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5} style={{ color: theme.onHero, fontSize: 34, fontWeight: "700", marginBottom: 4 }}>
          {wallet.balance ? walletMoney(wallet.balance.balanceKobo / 100) : "—"}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Ionicons name="flask-outline" size={14} color={theme.heroMuted} />
          <Text style={{ color: theme.heroMuted, fontSize: 12 }}>Sandbox wallet</Text>
        </View>
      </View>
        {wallet.error && <BudgetCopy theme={theme} error>{wallet.error}</BudgetCopy>}
      <SandboxNotice theme={theme} />

      {mode === "overview" && (
        <>
          {!wallet.account && !wallet.loading && (
            <BudgetCard theme={theme}>
              <Text style={{ color: theme.textPrimary, fontSize: 20, fontWeight: "700" }}>Set up your wallet</Text>
              <BudgetCopy theme={theme}>Complete verification to receive your dedicated account details and use wallet payments.</BudgetCopy>
              <BudgetButton title="Complete verification" theme={theme} onPress={() => router.push("/wallet-verification" as never)} />
            </BudgetCard>
          )}
          {wallet.account && (
            <BudgetCard theme={theme}>
              <BudgetCopy theme={theme}>Dedicated account number</BudgetCopy>
              <Text selectable style={{ color: theme.textPrimary, fontSize: 24, fontWeight: "700", letterSpacing: 1 }}>
                {wallet.account.accountNumber}
              </Text>
              <BudgetCopy theme={theme}>
                {wallet.account.bankName} · {wallet.account.accountName}
              </BudgetCopy>
              <BudgetButton
                title="Copy account number"
                theme={theme}
                secondary
                onPress={() => {
                  void Clipboard.setStringAsync(wallet.account!.accountNumber)
                    .then(() => Alert.alert("Copied", "Account number copied to clipboard."))
                    .catch(() => Alert.alert("Couldn't copy", "Select the account number to copy it."));
                }}
              />
            </BudgetCard>
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {([
              ["add-outline", "Fund wallet", "/deposit"],
              ["person-outline", "Pay a user", "/transfer"],
              ["swap-horizontal-outline", "Send to bank", "/withdraw"],
              ["time-outline", "History", "/wallet-history"],
            ] as const).map(([icon, label, route]) => <TouchableOpacity key={route} accessibilityRole="button"
              onPress={() => router.push(route)} style={{ flexGrow: 1, flexBasis: "45%", minHeight: 96, padding: 16, gap: 12, borderRadius: 18, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface }}>
              <Ionicons name={icon} size={23} color={theme.accent} />
              <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: "600" }}>{label}</Text>
            </TouchableOpacity>)}
          </View>
        </>
      )}

      {mode === "deposit" && (
        <BudgetCard theme={theme}>
          {wallet.account ? (
            <>
              <BudgetCopy theme={theme}>Transfer funds directly to your dedicated account number:</BudgetCopy>
              <Text selectable style={{ color: theme.textPrimary, fontSize: 32, fontWeight: "800", letterSpacing: 1.5, marginVertical: 8 }}>
                {wallet.account.accountNumber}
              </Text>
              <View style={{ gap: 4, marginVertical: 8 }}>
                <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: "600" }}>
                  Bank: <Text style={{ color: theme.accent, fontWeight: "700" }}>{wallet.account.bankName}</Text>
                </Text>
                <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: "600" }}>
                  Account name: <Text style={{ color: theme.textSecondary }}>{wallet.account.accountName}</Text>
                </Text>
              </View>
              <BudgetButton
                title="Copy account number"
                theme={theme}
                onPress={() => {
                  void Clipboard.setStringAsync(wallet.account!.accountNumber)
                    .then(() => Alert.alert("Copied", "Account number copied to clipboard."))
                    .catch(() => Alert.alert("Couldn't copy", "Select the account number to copy it."));
                }}
              />
              <BudgetCopy theme={theme}>
                Transfer to this account from any Nigerian banking app. Your TallySpends wallet will be credited automatically.
              </BudgetCopy>
            </>
          ) : (
            <>
              <BudgetCopy theme={theme}>
                {wallet.loading ? "Loading your dedicated account details…" : "Complete wallet verification to receive your dedicated account number."}
              </BudgetCopy>
              <BudgetButton
                title={wallet.loading ? "Checking…" : "Complete verification"}
                theme={theme}
                disabled={wallet.loading}
                onPress={() => router.push("/wallet-verification" as never)}
              />
            </>
          )}
        </BudgetCard>
      )}
      {mode === "history" && (
        <>
          {!wallet.loading && !wallet.error && !wallet.ledger.length && (
            <BudgetCopy theme={theme}>No wallet activity yet.</BudgetCopy>
          )}
          {wallet.ledger.map((entry) => (
            <BudgetCard key={entry.id} theme={theme}>
              <Text style={{ color: theme.textPrimary, fontSize: 18, fontWeight: "700" }}>
                {entry.amount > 0 ? "+" : ""}
                {walletMoney(entry.amount)}
              </Text>
              <BudgetCopy theme={theme}>
                {entry.description || entry.source}
                {"\n"}
                {entry.entryType} · {entry.status}
                {"\n"}
                {new Date(entry.createdAt).toLocaleString()}
              </BudgetCopy>
              {entry.status === "Reversed" && (
                <BudgetCopy theme={theme}>Reversed — funds returned.</BudgetCopy>
              )}
            </BudgetCard>
          ))}
          <BudgetCopy theme={theme}>Showing the latest 50 wallet entries.</BudgetCopy>
        </>
      )}
    </BudgetFrame>
  );
}

export function BankTransferScreen() {
  const { theme } = useAppStore();
  const wallet = useWallet();
  const flow = useWalletPayment(wallet.reload);

  const [banks, setBanks] = useState<BankItem[]>([]);
  const [banksLoading, setBanksLoading] = useState(false);
  const [bankSearch, setBankSearch] = useState("");
  const [showBankPicker, setShowBankPicker] = useState(false);
  const [selectedBank, setSelectedBank] = useState<BankItem | null>(null);

  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [narration, setNarration] = useState("");
  const [review, setReview] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accountLookup = useAccountName(selectedBank?.code || bankCode, accountNumber);
  const resolvedName = accountLookup.name;
  const resolving = accountLookup.loading;

  const blocked = flow.busy || !flow.ready || (!!flow.payment && paymentUnresolved(flow.payment));

  // Load backend banks
  useEffect(() => {
    let active = true;
    setBanksLoading(true);
    wallet.api
      .run((request) => walletApi.banks(request))
      .then((items) => {
        if (active) setBanks(items);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setBanksLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredBanks = useMemo(() => {
    if (!bankSearch.trim()) return banks.slice(0, 20);
    const q = bankSearch.toLowerCase();
    return banks.filter((b) => b.name.toLowerCase().includes(q) || b.code.includes(q)).slice(0, 30);
  }, [banks, bankSearch]);

  const selectBank = (b: BankItem) => {
    setSelectedBank(b);
    setBankCode(b.code);
    setShowBankPicker(false);
  };

  const check = () => {
    try {
      const code = selectedBank?.code || bankCode;
      const value = amountKobo(amount);
      if (!resolvedName || resolving) throw new Error("Wait for the recipient account name to be confirmed.");
      if (!/^\d+$/.test(code) || !/^\d{10}$/.test(accountNumber))
        throw new Error("Select a bank and enter a 10-digit account number.");
      if (!wallet.balance) throw new Error("Refresh your wallet balance first.");
      if (value > wallet.balance.balanceKobo) throw new Error("Insufficient wallet balance.");
      setError(null);
      setReview(true);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <BudgetFrame title="Send to a bank account" theme={theme}>
      <BudgetCopy theme={theme}>Available: {wallet.balance ? walletMoney(wallet.balance.balanceKobo / 100) : "—"}</BudgetCopy>
      {wallet.error && <BudgetCopy theme={theme} error>{wallet.error}</BudgetCopy>}
      <PaymentStatus flow={flow} theme={theme} />

      {/* Bank Picker */}
      <View style={{ gap: 6 }}>
        <Text style={{ color: theme.textSecondary }}>Bank</Text>
        <TouchableOpacity
          disabled={review || blocked}
          onPress={() => setShowBankPicker(!showBankPicker)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderWidth: 1,
            borderRadius: 14,
            padding: 16,
          }}
        >
          <Text style={{ color: selectedBank ? theme.textPrimary : theme.textSecondary }}>
            {selectedBank ? selectedBank.name : "Select recipient bank"}
          </Text>
          <Ionicons name={showBankPicker ? "chevron-up" : "chevron-down"} size={18} color={theme.textSecondary} />
        </TouchableOpacity>
      </View>

      {showBankPicker && (
        <View
          style={{
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderWidth: 1,
            borderRadius: 14,
            padding: 12,
            maxHeight: 240,
            gap: 8,
          }}
        >
          <TextInput
            placeholder="Search bank name or code"
            placeholderTextColor={theme.textSecondary}
            value={bankSearch}
            onChangeText={setBankSearch}
            style={{
              backgroundColor: theme.surfaceSoft,
              color: theme.textPrimary,
              borderRadius: 10,
              padding: 10,
              fontSize: 13,
            }}
          />
          {banksLoading ? (
            <ActivityIndicator color={theme.accent} />
          ) : (
            <ScrollView nestedScrollEnabled showsVerticalScrollIndicator style={{ maxHeight: 180 }}>
              {filteredBanks.map((b) => (
                <TouchableOpacity
                  key={b.code + b.name}
                  onPress={() => selectBank(b)}
                  style={{
                    paddingVertical: 10,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.border,
                  }}
                >
                  <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: "600" }}>{b.name}</Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 11 }}>Code: {b.code}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      )}

      {/* Account number */}
      <WalletInput
        label="Account number"
        value={accountNumber}
        onChange={setAccountNumber}
        theme={theme}
        numeric
        maxLength={10}
        editable={!review && !blocked}
      />

      {accountLookup.error && <BudgetCopy theme={theme} error>{accountLookup.error}</BudgetCopy>}
      {/* Account Verification Indicator */}
      {accountNumber.length === 10 && (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: -6 }}>
          {resolvedName ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="checkmark-circle" size={16} color={theme.success} />
              <Text style={{ color: theme.success, fontWeight: "700", fontSize: 13 }}>{resolvedName}</Text>
            </View>
          ) : (
            <TouchableOpacity
              disabled={!accountLookup.error || resolving || review || blocked}
              onPress={accountLookup.retry}
              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              {resolving && <ActivityIndicator size="small" color={theme.accent} />}
              <Text style={{ color: theme.accent, fontWeight: "600", fontSize: 12 }}>
                {resolving ? "Looking up account..." : accountLookup.error ? "Retry lookup" : "Select a bank to find the account name"}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <WalletInput
        label="Amount (₦)"
        value={amount}
        onChange={setAmount}
        theme={theme}
        numeric
        editable={!review && !blocked}
      />
      <WalletInput
        label="Narration"
        value={narration}
        onChange={setNarration}
        theme={theme}
        editable={!review && !blocked}
      />

      {error && <BudgetCopy theme={theme} error>{error}</BudgetCopy>}

      {review ? (
        <>
          <BudgetCopy theme={theme}>
            Confirm {walletMoney(amountKobo(amount) / 100)} to {resolvedName || `account ${accountNumber}`},{" "}
            {selectedBank?.name || `bank code ${bankCode}`}.
          </BudgetCopy>
          <BudgetButton
            theme={theme}
            title={flow.busy ? "Sending…" : "Confirm transfer"}
            disabled={blocked}
            onPress={() => {
              const code = selectedBank?.code || bankCode;
              void flow
                .send({
                  kind: "bank",
                  bankCode: code,
                  accountNumber,
                  amountKobo: amountKobo(amount),
                  narration,
                })
                .then(() => {
                  setReview(false);
                  setAmount("");
                });
            }}
          />
          <BudgetButton
            theme={theme}
            secondary
            title="Edit details"
            disabled={flow.busy}
            onPress={() => setReview(false)}
          />
        </>
      ) : (
        <BudgetButton theme={theme} title="Review transfer" disabled={blocked} onPress={check} />
      )}
    </BudgetFrame>
  );
}
