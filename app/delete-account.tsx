import React, { useRef, useState } from 'react';
import { Alert, Linking, TextInput } from 'react-native';
import { BudgetButton, BudgetCard, BudgetCopy, BudgetFrame } from '../components/BudgetUI';
import { useAppStore } from '../src/store';
import { supportEmail } from '../src/support/care';
import { useRouter } from 'expo-router';
import { AccountDeletionError } from '../src/security/accountDeletion';
import { ConfirmedAccountDeletionCleanupError } from '../src/security/accountDeletionFlow';
import { deleteAuthenticatedAccount } from '../src/security/accountDeletionAuthenticated';

export default function DeleteAccountScreen() {
  const { theme } = useAppStore();
  const router = useRouter();
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const requestReview = async () => {
    setError('');
    const body = 'I would like to request permanent account deletion and financial account closure. Please confirm any outstanding balances or obligations, the required identity verification, and which records must be retained, why, and for how long.\n\nPlease send the secure next steps. I have not included passwords, PINs, OTPs or identity documents.';
    try { await Linking.openURL(`mailto:${supportEmail}?subject=${encodeURIComponent('Account deletion and closure request')}&body=${encodeURIComponent(body)}`); }
    catch { setError(`Could not open your email app. Contact ${supportEmail} to request account closure.`); }
  };
  const confirmDeletion = () => {
    if (inFlight.current) return;
    setError('');
    if (!password.trim()) {
      setError('Enter your password to confirm account deletion.');
      return;
    }
    Alert.alert(
      'Permanently delete account?',
      'This action is destructive. The server must confirm deletion before this app signs you out and removes local account data.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete account', style: 'destructive', onPress: async () => {
          if (inFlight.current) return;
          inFlight.current = true;
          setDeleting(true);
          setError('');
          try {
            await deleteAuthenticatedAccount(password);
            setPassword('');
            router.replace('/auth');
          } catch (cause) {
            if (cause instanceof ConfirmedAccountDeletionCleanupError) {
              setPassword('');
              Alert.alert('Account deleted', cause.message);
              router.replace('/auth');
              return;
            }
            setError(cause instanceof AccountDeletionError
              ? cause.message
              : cause instanceof Error ? cause.message : 'Account deletion was not confirmed. Please try again.');
          } finally {
            inFlight.current = false;
            setDeleting(false);
          }
        } },
      ],
    );
  };
  return <BudgetFrame title="Delete account" theme={theme}>
    <BudgetCopy theme={theme}>Permanent deletion ends your access to TallySpends and removes eligible personal data when the server confirms it. It is different from logging out or temporarily deactivating your account.</BudgetCopy>
    <BudgetCard theme={theme}>
      <BudgetCopy theme={theme}>A confirmed server deletion is not proof that every wallet balance, linked-bank closure, provider obligation or legally retained record has reached final settlement. Review your financial accounts before proceeding.</BudgetCopy>
    </BudgetCard>
    <BudgetCopy theme={theme}>Before closure, outstanding wallet balances, pending deposits or transfers, reversals, disputes, fees, savings records and Ajo obligations must be resolved. Linked bank access and the dedicated wallet account must also be closed appropriately.</BudgetCopy>
    <BudgetCopy theme={theme}>Some financial, identity and fraud-prevention records may require legal retention. Support must confirm what will be deleted, anonymized or retained, the reason and the retention period before completion.</BudgetCopy>
    <BudgetCopy theme={theme}>Do not send your password, PIN, OTP, BVN, NIN or identity documents by email. A closure request requires secure identity confirmation. Your account remains open until completion is confirmed by the service.</BudgetCopy>
    <TextInput
      accessibilityLabel="Account password"
      secureTextEntry
      autoCapitalize="none"
      autoCorrect={false}
      value={password}
      onChangeText={setPassword}
      editable={!deleting}
      placeholder="Password"
      placeholderTextColor={theme.textSecondary}
      style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 12, color: theme.textPrimary, paddingHorizontal: 14, paddingVertical: 12, marginTop: 8 }}
    />
    {!!error && <BudgetCopy theme={theme} error>{error}</BudgetCopy>}
    <BudgetButton theme={theme} title={deleting ? 'Deleting...' : 'Delete account'} onPress={confirmDeletion} disabled={deleting} />
    <BudgetButton theme={theme} secondary title="Request closure review by email" onPress={() => void requestReview()} />
  </BudgetFrame>;
}
