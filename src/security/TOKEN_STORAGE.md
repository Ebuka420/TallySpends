# Session token storage

All token persistence goes through `tokenStorage.ts`. Android and iOS use one
SecureStore record for the access/refresh pair, with
`WHEN_UNLOCKED_THIS_DEVICE_ONLY`. No biometric prompt is added to token reads;
the existing PIN and biometric app lock remain separate.

On the first native read, legacy AsyncStorage tokens are copied to SecureStore
and read back before removal. A failed initial copy preserves the original
session for retry. An existing secure record always takes precedence. Ordinary
storage holds only a non-secret migration/revocation marker. A missing or corrupt
vault after migration never falls back to legacy tokens.

Rotation and account changes persist a blocked marker before replacing the pair.
Interruption at this stage can require signing in again instead of restoring old
credentials. Logout writes both a blocked marker and a secure null record,
attempting both even if one store fails. Legacy cleanup is retried during reads.
Operations are serialized alongside the existing session generation checks.

Web has memory-only sessions; reload requires sign-in. Persistent web sessions
would need a separately agreed backend cookie design. No backend routes or
authentication payloads changed here.

Validation includes synthetic storage failures, restart/migration, refresh
rotation, concurrent logout, account switching, access-only sessions, web storage,
PIN and biometric policy tests. Native storage is mocked in these tests.

Before distributing a rebuilt APK, test an upgrade over an existing signed-in
installation, cold starts, device lock/unlock, refresh, account switching and
logout on real Android/iOS devices. Test with actual token sizes: native storage
may reject large values. SecureStore is already installed and configured; this
change does not add a native dependency or alter signing credentials.

Limitations: device storage failure can prevent durable writes; if both stores
fail during logout, only in-process revocation is guaranteed. Cleanup failures
can temporarily leave legacy plaintext on disk, although it is never a fallback
after migration. Deletion cannot erase historical device backups. Tokens remain
in process memory while used. Rooted/instrumented devices are not protected by
this change. iOS Keychain entries may survive reinstall. OCR credentials and
other non-token caches are outside this remediation and remain unchanged.
