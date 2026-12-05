# Sandbox integration handoff — 15 November 2026

## 3 December 2026 live KYC recheck

- The current staging Swagger was retrieved successfully. It exposes `GET` and
  `POST /api/wallet/kyc`, plus `POST /api/wallet/kyc/session`. The submission
  schema includes BVN, address and identity details; it does not publish a
  separate NIN submission endpoint.
- Both existing synthetic staging accounts passed login (HTTP 200), KYC status
  reads (HTTP 200, `nextStep: done`) and wallet-account reads (HTTP 200). The
  current frontend KYC and wallet-account decoders accepted both responses.
  Credentials, identity fields and account numbers were not logged.
- The 26 November backend-owner confirmation below supersedes the older BVN
  discrepancy notes. It is incorrect to cite that discrepancy as a current
  backend blocker. Staging matching is deliberately relaxed; production
  matching remains enforced according to the confirmed backend policy.
- The Profile NIN/BVN "Coming soon" cards have now been replaced by the shared
  backend-driven verification flow used by `/wallet-verification`. Identity
  checks use the server-issued Dojah session; BVN/address details use the
  existing authenticated wallet KYC submission endpoint.
- This check did not create a new verification session, submit identity details,
  or open an account. Successful reads of already-completed accounts do not
  independently validate a fresh Dojah verification journey on a device.

### Profile KYC implementation

- `app/complete-profile.tsx` embeds the working flow and keys the screen to the
  authenticated owner, clearing sensitive form/widget state on account changes.
  The existing profile-address editor and save endpoint remain intact.
- `components/WalletKycScreen.tsx` shares the email, identity, review, details,
  account-opening and completed states between Profile and Wallet. It prefills
  saved address/phone details without overwriting edits, reports field errors
  while editing, disables submission while busy, and clears BVN on blur,
  backgrounding or successful submission. BVN is never persisted locally.
  The widget respects safe areas and reduced motion and offers load-error retry.
  Closing it always rechecks the backend; a widget event cannot mark KYC done.
- `src/wallet/kyc.ts` supplies field-level validation without changing endpoint
  contracts. `src/wallet/useKyc.ts` uses stable API callbacks, prevents duplicate
  submissions, bounds account-opening polling, pauses on blur/background, and
  prevents an in-flight poll from restarting after cancellation. Account lookup
  errors remain visible for retry; missing accounts are never synthesized.
- `src/wallet/kycFlow.test.cjs` covers lifecycle, duplicate requests, polling,
  late responses, inline validation, prefilling, BVN clearing, email routing and
  hosted-widget dismissal. Together with the KYC adapter and Dojah tests,
  all 30 targeted tests pass. The full Node regression suite passes (369 tests,
  using the required staging API-origin configuration with mocked requests).
  TypeScript and lint on the changed code pass. Expo exported both Android and
  iOS JavaScript bundles successfully to `.expo/profile-kyc-validation` using
  `--no-bytecode --no-minify`; this is a bundle check, not an APK or native build.
- Device acceptance still needs a fresh account: verify email, complete the
  hosted identity check (including its configured identity-document steps),
  submit valid BVN/address details, and observe backend-confirmed wallet opening.
  Also check cancellation, retry, account switching and background/resume on
  Android and iOS. No separate NIN endpoint or local NIN-verification result was
  invented, and no live KYC submission was made during this implementation.

### Reported iPhone duplicate-identity failure

- The reported phone/BVN-linked message is not accompanied by a sanitized
  response capture. No actual POST status, machine-readable error code or
  response body can be confirmed from this checkout; earlier staging checks
  used status reads only and did not submit KYC details.
- The form serializes the current BVN on each POST; a regression test submits
  two different BVNs and verifies both serialized values. The error-card
  action checks GET `/api/wallet/kyc` status and does not resubmit. Editing
  clears ordinary stale submission errors, while explicit duplicate-BVN and
  duplicate-phone conflicts remain visible, block further submission and
  offer a privacy-safe email recovery request during the current app session.
- The client maps only explicit duplicate identity codes or the documented
  `details_rejected` duplicate message to identity-conflict recovery. Other
  machine codes retain their distinct user guidance. It does not log the
  response or identity fields.
- During the active session, a confirmed duplicate conflict remains locked
  until `GET /api/wallet/kyc` returns `identityConflictResolved: true` (or
  `identity_conflict_resolved: true`). The client exposes a separate
  “Check resolution” action; an unchanged `submit_details` status does not
  unlock another submission. This status field is a proposed backend contract,
  not confirmed by the current Swagger/API response. Backend must expose it only
  after the uniqueness conflict has actually been resolved and the normal
  identity checks still pass.
- The hosted Dojah view now checks backend KYC status every five seconds for up
  to two minutes while visible. It closes/advances only after the backend
  reports a different `nextStep`; widget callbacks alone are not authoritative.
  The iOS/Android safe-area and 48-point close-control changes are source-level
  fixes and still require physical-device acceptance.
- Backend follow-up is required to provide the exact status and a redacted
  response fixture (`code` and `message` only), confirm whether the conflict
  comes from phone/BVN binding or a reused Dojah sandbox identity, and define
  the authorized account-recovery path. The backend must keep returning a
  stable conflict across app restarts; the frontend does not persist identity
  conflict details. Do not send BVN, phone number, email, tokens or identity
  documents in diagnostics. Frontend evidence alone cannot distinguish a
  backend uniqueness conflict from sandbox-provider behavior.

## 1 December 2026 frontend/backend contract update

### Confirmed frontend integrations

- Avatar upload and profile patch adapters now match the live staging multipart
  and validation contracts. Uploaded URLs are refreshed from the backend rather
  than constructed by the app.
- Receipt OCR consumes the authenticated staging endpoint and preserves manual
  correction. Camera/gallery capture, JPEG conversion/compression, byte/dimension
  checks, cooldown, timeout and account isolation are implemented.
- Duplicate BVN handling preserves the exact duplicate-wallet backend message.
- No production endpoint, credential, account deletion, wallet mutation or live
  KYC submission was used.

### Account deletion contract and remaining safety conditions

- Settings exposes the Delete Account screen. The authenticated client sends
  `POST /api/users/me/delete` with JSON `{ "password": "<reauthentication>" }`.
  The Swagger request schema makes `password` nullable, but the client requires
  a non-empty password before sending. The live Swagger documents HTTP 200, 401
  and 429 only; it has no response body schema. The client treats HTTP 200 as
  confirmation unless a JSON body explicitly says `success: false`.
- On HTTP 200 only, the app now fences the deleted owner and performs scoped
  local cleanup: access/refresh tokens, PIN and biometric credentials,
  profile/avatar references, transaction/expense, budget/savings and linked
  account caches, Coach history/memory, recipient/classification data,
  notifications, onboarding/tutorial state, pending OCR/signup/SMS work and
  other owner-scoped records. Shared registries are filtered by owner rather
  than deleted wholesale. Device-wide preferences and other users' data are
  preserved.
- In-flight owner writes are drained and later writes fenced. Hashed deletion
  tombstones in AsyncStorage and SecureStore prevent session restoration after
  restart, including when ordinary token cleanup encounters an error. Cleanup
  failures are surfaced and access to the deleted session remains blocked.
  Nine focused mocked deletion-cleanup tests pass; no actual deletion request
  was sent.
- Native image caches are global/URL-scoped; the client deliberately does not
  clear them globally because doing so could erase another user's cache.
- Swagger does not document wallet/bank closure, linked provider revocation,
  pending deposits/transfers, balance or Ajo/savings obligations, preflight,
  record retention, or cascade semantics. A successful account endpoint response
  cannot be treated as proof these conditions are resolved. Backend owner must
  publish the closure contract before destructive acceptance.

### Genuine backend dependencies

- Authorized staging avatar and OCR success/error fixtures are still required
  for response-shape and device acceptance.
- KYC duplicate BVN handling requires a separate authorized staging negative
  fixture; no live BVN was submitted.
- Account-scoped transaction/analytics/heatmap, Coach server-history scope,
  budget populated-status failure, and account-deletion closure semantics
  remain backend dependencies listed in the existing audit.

## Final account-deletion cleanup and staging build status

- The backend contract remains `POST /api/users/me/delete` with JSON
  `{ "password": "<reauthentication>" }`; local cleanup starts only after
  confirmed HTTP 200. Swagger still does not define a success body, cascade,
  preflight or revocation response. The client treats HTTP 200 as confirmed
  unless the body explicitly says `success: false`.
- Backend/provider owners still need to document wallet and linked-bank
  closure, Mono/Anchor revocation, pending transfers/deposits, outstanding
  balances and Ajo/savings obligations, statutory retention, refresh-token
  revocation and support/recovery semantics. These remain unresolved; no
  destructive request was made.
- Verification after cleanup: **340/340** Node regression tests; TypeScript;
  Expo package compatibility; Expo Doctor **20/20**; Android and iOS JavaScript
  exports; and `git diff --check` all passed. Nine focused mocked deletion
  tests passed. No production, KYC, money-movement or account-deletion request
  was performed.
- Source config resolves to Expo SDK 58, application ID
  `com.ballerdict.TallySpends`, staging API, internal APK distribution,
  disabled Android backup, blocked `RECORD_AUDIO`, configured SecureStore,
  camera/gallery support and a non-exported SMS receiver. `.easignore` excludes
  local environment and signing files. Staging public Mono/Dojah test
  identifiers are configured; remote EAS environment values were not verified.
- No APK was produced. Cached EAS CLI 27.11.0 meets the configured minimum and
  JDK 21 exists outside PATH, but Android SDK/ADB/Gradle, Android Studio and a
  local keystore are absent. `staging` inherits the remote EAS `preview`
  environment; inline staging API and public sandbox identifiers are correct,
  but additional remote variables and signing were not inspected. No EAS source
  upload was performed. Consequently no build ID, APK link, checksum, signing
  fingerprint or actual merged-manifest inspection is available. Android
  Testing Round 2 remains blocked.
- The Android and iOS JS exports were rerun with explicit staging API and
  public Mono/Dojah test identifiers; both bundles contain those staging
  values. This does not inspect any remote EAS environment variables.

## Confirmed backend isolation and KYC update — 26 November 2026

This update supersedes the earlier staging-BVN discrepancy and storage-credential
concerns below. It records backend-owner confirmation; it is not evidence of a
new frontend submission, money movement, production request, or EAS build.

### KYC and BVN policy

- **Staging:** BVN matching is deliberately disabled because Dojah and Anchor
  sandbox BVNs do not match. This is a staging-only accommodation for synthetic
  end-to-end tests.
- **Production:** BVN matching is enforced server-side. A mismatch returns
  HTTP `400` with `bvn_mismatch`.
- The mobile client must not add a bypass, infer a successful match, or weaken
  production behavior. It continues to display the backend's KYC state and
  machine-readable error safely.
- The backend owner may temporarily enable staging matching for an authorized
  negative test. That test must use a synthetic account and must not change
  production configuration.

### Staging storage isolation

- Staging now has its own Supabase project, avatars bucket, and credentials;
  it no longer has production storage credentials.
- Only the backend writes to storage. The app must use backend-provided URLs
  and must not receive Supabase service credentials.
- JPEG, PNG, and WEBP images up to 5 MB are accepted by the confirmed backend
  storage contract. Client-side validation remains advisory; server-side
  validation remains authoritative.

### Current frontend status and authorized next tests

- The hosted Dojah UI, backend-status recheck after dismissal, KYC details,
  under-review state, account-opening progress, and backend account-details
  readback are now implemented in the mobile UI.
- Before any execution, use a fresh authorized **staging-only** account and
  synthetic identity fixtures. Do not use customer data, real BVNs, production
  sessions, production storage, or real funds.
- Planned KYC evidence: status before/after the hosted widget, conditional
  phone handling, under-review handling, account-opening polling, and a
  backend-returned account readback. A staging-only mismatched BVN is expected
  to proceed while matching is disabled; with matching temporarily enabled, it
  must return `400 bvn_mismatch` without a created account.
- Planned wallet evidence (requires separate explicit approval): two synthetic
  accounts, a small authorized sandbox P2P transfer and bank transfer, balance
  reconciliation, repeat request using the same idempotency key, concurrent
  duplicate attempt, pending-status reconciliation, and cross-account object
  access rejection. No money movement has been executed.
- Planned storage evidence: upload only approved synthetic JPEG/PNG/WEBP
  fixtures through the backend, then verify staging URLs/buckets do not expose
  production data or credentials. Direct storage writes and production access
  are out of scope.

### Internal Android APK readiness

- The EAS project is `@ballerdict/TallySpends` with project ID
  `359be9f0-9224-4d7c-9e32-e81c0010b625`. The Android application ID is
  `com.ballerdict.TallySpends`.
- The `staging` profile inherits the internal-distribution APK settings from
  `preview`, targets the staging API, and enables only staging public SDK
  identifiers. Production settings are not inherited into that profile.
- `.easignore` excludes local environment files, key/certificate formats,
  `.git`, and the staging integration runner. Local test credentials therefore
  must remain in ignored `.env*.local` files and must never be copied into
  `eas.json`, source, fixtures, or build logs.
- EAS CLI is available through the supported cached `npx eas-cli` tooling.
  Remote signing-credential metadata still requires an Expo credentials-viewer
  confirmation; no credential was created, replaced, downloaded, or reset.
- When explicitly authorized, generate the internal staging APK with:
  `npx eas-cli@latest build --platform android --profile staging`.
  Do not run this command until the signing-credential viewer and remote EAS
  staging-environment values have been confirmed.

## Recovery implementation update — 25 November 2026

### Recovered and completed

- Replaced direct receipt OCR-provider usage with authenticated
  `POST /api/receipts/ocr` multipart requests. The in-app file remains a JPEG,
  size/format checks and bounded compression are retained, and 429 responses
  are rate-limited per account without automatic repeat uploads.
- Restricted API environment selection to the approved staging and production
  hosts. Arbitrary HTTP hosts and unknown HTTPS hosts are rejected.
- Removed the previously unapproved sandbox Mono key, then restored the
  backend-approved test public key in the staging EAS profile and ignored local
  `.env.local` after it was supplied. Production remains separately configured.
- Migrated wallet account lookup to `GET /api/wallet/account` and removed
  fabricated account-name, bank-name and status fallbacks.
- Added machine-readable wallet error handling for insufficient funds, invalid
  amount/bank/account details, wallet readiness, recipient verification,
  unavailable service and failed transfer responses.
- Preserved persisted payment keys and exact drafts across reload/restart.
  P2P network uncertainty retries the original POST only; P2P Pending outcomes
  use the transfer status route; bank transfers never repost when status polling
  is available.
- Added KYC decoding and API adapters for status, identity sessions, detail
  submission and dedicated-account lookup. `needsPhone` is preserved as a
  conditional field. Identity success callbacks remain non-authoritative.
- KYC account-opening polling is bounded to 24 five-second attempts and stops
  on logout/account switch/unmount. The polling timer now resumes after app
  inactivity.
- Identity-session duplicate submission is retained while a widget/session
  remains active and released only after dismissal or session failure.
- Converted the malformed `cemcs-microfinance-bank.png` asset from JPEG payload
  to a valid PNG. A workspace-wide bank PNG signature check now passes.
- Changed the custom SMS receiver export flag to `false` to reduce the Android
  attack surface; physical broadcast and manifest behavior still require testing.

### Validation

- `npm run typecheck`: passed.
- Focused wallet/KYC/OCR suite: 34 passed, 0 failed.
- Complete CommonJS suite: latest captured run 285 passed, 0 failed.
- Bank PNG signature validation: passed.
- Expo Doctor: 19/20 checks passed. React Native Directory metadata validation
  failed because the catalog endpoint did not return a usable response.
- Staging Swagger at the authoritative staging hostname was downloaded and
  inspected for wallet, KYC and OCR operations. DNS from this workspace later
  prevented a live recheck and the exact Expo SDK 54 documentation read.

### Remaining UI requirements

KYC API and state management are implemented, but no existing screen contains
the approved Dojah widget or BVN/details-confirmation UI. Codex should add:

- Identity widget launch/dismiss handling using the returned widget/session
  fields, followed by backend status recheck.
- BVN, address, city and Nigerian-state fields.
- Conditional phone input controlled by `needsPhone`.
- Account-opening progress and a safe account-details readback state.
- Explicit cancellation, unavailable-service and under-review states.

No visual redesign is required.

## Non-UI verification update — 25 November 2026

### Environment and API

- `EXPO_PUBLIC_API_URL` is required. The API resolver no longer silently falls
  back to production when that variable is missing.
- Development, preview, staging and `.env.local` configure staging; production
  explicitly configures production in `eas.json`.
- Staging Swagger is reachable and returns the live staging specification.
- Live unauthenticated checks return 401 for wallet balance, wallet KYC and OCR/KYC
  session POST routes. This confirms authentication gating but does not prove an
  authorized staging account or wallet/KYC/OCR success response.
- The live Swagger response lists the wallet and KYC endpoints but omits detailed
  response schemas and several reported 202/400/403/422/502/503 examples.
- The OCR Swagger operation lists 200/401/429 only and does not provide the
  multipart request schema. Real authenticated OCR upload validation remains
  blocked until an authorized synthetic staging account is available.
- No sandbox wallet credit, transfer or financial mutation was attempted.

### Mono

- The backend-approved Mono staging test public key is configured in the EAS
  `staging` profile and ignored local `.env.local`; neither is configured in the
  `production` profile. The local file is Git-ignored.
- Android bundle export confirms the approved public key is present in the
  staging bundle. `app/linkbank.tsx` passes it to the native `MonoProvider`;
  the existing authorization-code exchange and linked-account confirmation
  remain wired to the authenticated backend.
- This is static/configuration verification only. No native Mono Connect session,
  test-bank authorization or authenticated backend link was run.

### Android and security

- The SMS receiver plugin and native module manifests now both use
  `android:exported="false"` for the custom receiver.
- `android.permission.RECEIVE_SMS` remains declared and the receiver listens for
  `SMS_RECEIVED`.
- Real incoming-SMS detection remains a real-device requirement. Static manifest
  consistency alone does not prove broadcast delivery, Android version behavior
  or Play policy approval.
- Android `allowBackup` is disabled in `app.json`.
- SecureStore token storage uses `WHEN_UNLOCKED_THIS_DEVICE_ONLY`; Android
  backup storage is disabled at the app configuration level.
- Application package: `com.ballerdict.TallySpends`.
- No private key or OCR credential was found in source or in the exported
  Android bundle. The bundle contains the public production host in the
  approved-host allowlist, but its configured API host is staging and no
  production fallback is performed.
- Android export completed and the exported asset list contained every bank PNG.
  All 32 bank PNG files passed signature validation.

### Validation

- TypeScript: passed.
- Complete CommonJS suite: 285 passed, 0 failed.
- The complete suite must be launched with `EXPO_PUBLIC_API_URL` explicitly set;
  it does not silently select staging or production.
- Expo Doctor: 20/20 checks passed.
- Android bundle export: passed twice; no native APK/AAB was built.
- `npm audit --omit=dev --audit-level=high`: 3 moderate findings in
  `minimatch` through Expo fingerprint tooling. Fixing them with
  `npm audit fix --force` would introduce a breaking Expo 52 downgrade; no
  breaking dependency change was made.
- Staging APK remains not requested or submitted.

### Follow-up review and integration-test preparation

#### Mono and Dojah staging configuration

- The approved Mono and Dojah test public keys are configured in the EAS
  `staging` profile and the ignored local `.env.local`. Configuration assertions
  confirm the local and EAS staging values match and neither public key is set
  in the production profile. The local file is Git-ignored.
- The Mono public key is expected in the Android JavaScript bundle; it is a
  public identifier, not provider private credentials. No private Mono key
  should ever be exposed to the app.
- The Dojah widget ID and reference ID must come from the backend KYC-session
  response. The KYC service validates and returns these fields. The supplied
  widget ID is intentionally not hardcoded into app configuration.
- The KYC widget UI now consumes the staging public identifier only to launch
  a backend-issued session. It does not hardcode a widget ID/reference or
  trust a client callback as verification success.
- Expo project metadata and the staging Android keystore have since been
  inspected read-only. The remote preview environment has no project- or
  account-level `EXPO_PUBLIC_*` variables; the staging profile's explicit
  public values are therefore the active configuration pending build-time
  confirmation.

#### Dependency advisory investigation

- `npm audit --omit=dev --json` reports 3 moderate vulnerable-package records
  for `minimatch` through `expo@58.0.26` -> `@expo/fingerprint@0.21.10` ->
  `minimatch@10.2.6`. The advisory covers versions below `11.0.1`.
- The full audit also identifies vulnerable TypeScript-ESLint package records
  and `uuid` through development tooling. The full report has 10 moderate
  records; this is a count of affected package paths, not 10 distinct
  vulnerabilities.
- Metro exported 2,285 app modules to a plain Android JavaScript bundle.
  Searches found no `minimatch`, `globparts` or `@expo/fingerprint` code in the
  application bundle. The affected Expo fingerprint path is used by Expo
  project/build tooling, not by the exported app JavaScript. The affected code
  could still impact local/CI tooling when processing attacker-controlled glob
  patterns; keep Expo CLI/build inputs trusted.
- No dependency changes were made. `npm audit` proposes an Expo 52 downgrade as
  its automatic fix, which is not acceptable. Do not run `npm audit fix
  --force`; revisit with a compatible Expo-supported dependency resolution.

#### Bundle, URL and credential scan

- Android JavaScript bundle export succeeded with local staging variables.
- The exported Hermes bundle contains the staging API URL and the approved Mono
  public test key. The approved Dojah public key is not in the bundle because
  the outstanding widget UI does not consume it yet.
- Scanning found no OCR.space host, OCR credential, private-key marker or
  supplied test-account credentials. No account credentials were available in
  the secure local environment during this verification.
- The current production API hostname string is also present in the bundle as
  the source-level approved-host allowlist constant. This is a public service
  address, not a credential. The compiled `EXPO_PUBLIC_API_URL` value is
  staging; the resolver requires an explicit approved URL and has no fallback.
  No API client selects production in the staging configuration. Removing the
  unused production hostname from staging artifacts is optional hardening, not
  evidence of a production request.
- The generic `test_pk_` prefix is present as a Mono validation string, not an
  actual test key.
- Temporary export files from the earlier scan were removed. The latest
  verification export is temporary and will be removed after this update.

#### Static Android and EAS review

- Staging EAS profile extends `preview`, selects the preview environment,
  builds an internal Android APK, and supplies the staging API URL, OCR flag,
  and approved Mono/Dojah public keys. It resolves to package
  `com.ballerdict.TallySpends`.
- EAS project-level variables and signing credentials could not be inspected.
  At the time of this earlier review the CLI had not been made available; a
  later local-cache check found EAS CLI 27.11.0. No build was submitted.
- `app.json` declares CAMERA, RECORD_AUDIO and RECEIVE_SMS. App-source search
  found camera usage for QR/photo capture but no audio-recording API. Review
  whether RECORD_AUDIO is required by the configured Expo Camera plugin and
  remove it if not required before release.
- The SMS receiver is not exported in both the module manifest and config
  plugin; the config plugin applies `BROADCAST_SMS` sender permission, and
  `RECEIVE_SMS` remains declared. The system broadcast path has not been
  exercised on a device. Google Play SMS permission declaration/approval remains
  a separate distribution requirement.
- `allowBackup` is false. Expo SecureStore's installed config plugin defaults
  to Android backup configuration and its bundled backup/data-extraction rules
  exclude the `SecureStore` shared-preferences file. The merged APK manifest and
  device-to-device restore behavior still need verification on a generated APK.
- All 32 bank PNG signatures pass validation.
- Final verification: TypeScript passed; the complete automated suite passed
  285/285 with local staging variables; Expo Doctor passed 20/20; Android
  bundle export passed and the staging configuration assertions passed.
- All 79 assets listed by the Android export were included; all 32 bank PNG
  signatures pass validation. This is not a native APK or merged-manifest check.
- The exact Expo SDK 54 docs remain unreachable because `docs.expo.dev` DNS
  resolution fails in this environment. This project currently declares Expo
  `~58.0.26`; no SDK migration was attempted.

#### Authorized staging test plan

Credentials were read at runtime from the ignored local test config. They were
not copied into source, output, or this handoff. The local runner uses a fixed
staging origin and reports only test labels, status codes, and pass/fail state.

##### Authenticated read-only results — 25 November 2026

- Both synthetic accounts: login, refresh, profile identity, wallet balance,
  wallet ledger, wallet account, KYC status, and transaction-feed HTTP 200
  responses passed response validation.
- The profile identities and wallet account numbers were distinct across the
  two accounts. No identity, account number, balance, ledger row, transaction
  ID, or token was retained in test output.
- Both transaction feeds were valid but empty. Cross-account transaction-object
  access could not be tested without an existing transaction; this is
  inconclusive, not a confirmed authorization failure.
- OCR upload was skipped pending the backend's multipart contract. No KYC
  session/application/details request or wallet money movement was made.
- Logout and SecureStore account switching were not exercised in the native
  app; these remain device checks after an approved internal APK.

##### OCR contract information required

Before uploading even a synthetic receipt, the backend developer must confirm:

- The exact multipart field name (the current client sends `file`).
- Accepted MIME types/filename requirements and the maximum upload size (the
  client currently sends JPEG and caps the file at 1,000,000 bytes).
- Success status, content type, and JSON response shape (the client expects
  HTTP 200 with a non-empty `text` string).
- Error status/body formats and `Retry-After` header units for rate limiting.

##### Remaining authorized checks

- **Wallet movement:** do not call `/api/wallet/send` or
  `/api/wallet/transfer` until the user separately approves the exact test,
  recipient, amount, and idempotency key.
- **KYC submission:** follow the confirmed environment policy above. Staging
  deliberately permits the synthetic Dojah/Anchor BVN mismatch; production
  must continue to reject it with `400 bvn_mismatch`. No frontend bypass is
  permitted.
- **Mono:** use only the approved test key and provider test-bank details; no
  live Mono Connect session or authenticated bank link has been tested. Do not
  use real bank credentials.
- Keep any further evidence limited to redacted route/status/timing/request IDs.
  Remove local test credentials after testing.

#### Internal APK and post-build device verification

The existing internal APK profile is configured; real-device checks are
post-build checks, not prerequisites to requesting an authorized staging APK.
After the remaining UI work and EAS remote signing/environment confirmation,
obtain user approval before invoking the staging build. Do not distribute the APK.

On the signed internal testing APK:

- Inspect package ID, resolved staging API URL, merged permissions,
  `android:exported` receiver value, `BROADCAST_SMS` permission,
  `allowBackup`, backup/data-extraction rules and signing identity.
- Install fresh and upgrade over a prior signed-in test install. Exercise
  SecureStore cold start, device lock/unlock, token refresh, account switch,
  logout, and confirm old credentials cannot reappear.
- With user consent and a controlled test SMS source, verify one eligible
  synthetic debit/credit notification is detected and queued; reject OTP and
  unrelated messages; verify opt-out stops detection. Do not cause a real
  financial transaction to generate test SMS.
- Extract the APK and scan DEX/assets/Hermes bundle for private credentials,
  unexpected test account details and API URLs. The public Mono test key is
  expected in a staging bundle after approved provisioning.
- Verify Play Console RECEIVE_SMS policy status before external distribution.

### Current readiness decision

Static verification and the authenticated read-only checks listed above are
complete. OCR remains blocked on the backend multipart contract; object-level
transaction isolation is inconclusive because both feeds were empty. The
staging/production BVN policy is now confirmed, and the Dojah/KYC UI is
implemented. The project is technically configured to generate an internal
staging APK after EAS signing/environment confirmation. No EAS build was
submitted. Device SMS/SecureStore/merged-manifest testing follows an approved
APK build.

### Remaining launch/VAPT blockers

- OCR upload after multipart contract confirmation; cross-account transaction
  object check after the test accounts have readable transactions; Mono
  Connect/link test using provider test-bank details.
- Wallet money-movement tests require separate user approval. The staging-only
  BVN mismatch is intentional; production mismatch rejection still needs an
  authorized negative test once the backend enables staging matching.
- Confirm authenticated Dojah widget/session behavior against the supplied
  staging configuration after the internal APK is approved.
- Real Android and iOS account-switch/logout/SecureStore testing.
- APK extraction, merged-manifest review and APK-level credential scan.
- Android manifest and SMS receiver real-device review.
- Confirm authenticated Dojah session/callback behavior against the supplied
  staging configuration after the remaining UI is available.
- Backend 202/400/403/422/502/503 response examples for wallet operations.
- Backend source or authorized testing evidence for claimed server controls.
- Expo SDK/documentation mismatch: the repository declares Expo `~58.0.26`,
  while the workspace instruction names SDK 54 documentation. The exact Expo
  SDK 54 documentation could not be retrieved from the current network DNS
  environment. No SDK migration was performed.

> Update, 19 November 2026: see [current backend status](src/BACKEND_STATUS.md)
> for the latest audit. Planning and coach history adapters now exist; analytics
> and help chat use backend responses, and production demo wallet code has been
> removed. Historical deferrals below are not a current integration checklist.

## Confirmed sandbox expense contamination — 19 November 2026

Inspection of the connected iPhone found 26 November expenses totaling
₦1,226,465.92, all with source `BankSync`, in the authenticated backend feed.
The app's bank integration is sandbox-only. The frontend now excludes these
records from the shared personal transaction feed, preserving Manual and Sms
records. Analytics summaries are withheld for accounts containing sandbox bank
rows because the current summary response cannot separate test and real activity.

Backend work: identify and remove sandbox records within the correct authenticated
user scope, retain explicit account/transaction environment provenance, and exclude
sandbox activity from personal analytics and spending aggregates. No backend rows
have been deleted by the frontend. Do not promote historical sandbox data by merely
switching Mono keys; live-bank support needs a documented provenance contract.

The supplied **TallySpend API Contract for Frontend (1).pdf** and wallet message
resolve the earlier response-schema requests for wallet, recipients, Mono,
manual transactions, profile, budgets, savings, Ajo and chat. This supersedes
the earlier Swagger-only handoff. No new schemas are needed for the wallet work.

## Implemented in the frontend

Email integration follow-up: [the current email audit](src/security/EMAIL_INTEGRATION.md)
documents the existing password-reset routes, completed resend/error handling,
and missing email-verification and email-preference contracts. Resend/domain/DNS
configuration stays on the backend. No provider secret or invented email route
has been added to the frontend.

- Wallet balance and latest 50 ledger entries use server amounts/statuses. The
  home wallet card opens the wallet screen. Tracker balances remain separate.
- Virtual-account GET handles 404; explicit Create calls the idempotent POST.
- TallyTag/payment-ID/QR lookup verifies the server recipient and rejects self
  payments. Confirm sends `POST /api/wallet/send` with integer kobo.
- Bank transfers use `POST /api/wallet/transfer`, then GET status for Pending.
  A manual bank-code/account-number form supports sandbox testing. Bank picker
  and pre-transfer name lookup are **deferred at the user's request**.
- Both payment flows save one key and the exact draft per account before sending.
  Uncertain retries reuse them across screen changes and restarts. P2P retries
  replay the same POST; bank polling reads status. No demo transaction is added.
- Refresh is shared by profile, banking, QR, chat, notifications, feedback,
  Youngins, password changes and wallet. Refresh 401 clears credentials and
  authentication. Password-change/verification token rotation is also preserved.
- Profile focus no longer opens a repeated sign-in alert; temporary failures
  display a retry message. Address remains backend-backed; adult NIN is mocked.
- Mono sends `{ monoCode }`, decodes the documented response and checks that
  the returned account ID is Linked in the subsequent account list. Null balances
  remain unavailable, rather than becoming zero.
  Mono is configured with a sandbox public key: its accounts/balances are sample
  data, explicitly labeled in the link flow and dashboard cards. The local Expo
  key is in ignored `.env.local`, matching the existing EAS development key.
- Dashboard cards now use native horizontal scrolling in both directions, plus
  arrows and tappable selectors. The previous right-only gesture rejected left
  swipes toward the peeking card. Account selection is preserved across refreshes;
  dashboard requests use the same stable account scope as the linking screen.
- The Add action opens Record a transaction: Income/Expense, documented category
  IDs 1–6 and method IDs 1–4, POST 201 bare ID, then GET list confirmation.
  Unknown outcomes are not automatically posted again. Existing local entries,
  receipt scanning and budget-local recording are not migrated by this change.

## Verification and remaining work

### New-account planning and profile completion

Local planning documents are now scoped to the authenticated profile owner.
New accounts start with no plans, transactions or demo opening funds. Old
device-wide `ts_demo_wallet_v1` and `ts_txs` records remain untouched, but cannot
be automatically attributed to any user and are no longer shown by this flow.
Existing per-owner plans reload when that owner returns. Empty activity shows
"No insights yet" rather than rotating zero-value statistics.

Profile now links to `/complete-profile`. Address saving remains server-backed;
NIN stays a placeholder and BVN is "Coming soon", as requested. No NIN/BVN
numbers are collected. Backend verification contracts remain needed for both.

### Smart Coach attachments

The plus menu, camera capture, photo/PDF selection, thumbnails, removal and local validation are
implemented. Proposed product limits: 3 files per message, 5 MiB per file, photos
(JPEG/PNG/WebP/HEIC/HEIF) and PDF only; no videos. Confirm supported formats and
limits on the server, including content validation and any HEIC conversion needs.

Live Swagger currently defines `POST /api/chat` as JSON `{ message }` with
`additionalProperties: false`, and has no upload endpoint. Please provide the
authenticated upload/message contract (multipart or attachment IDs), responses,
and attachment metadata in chat history, plus deletion/retention behavior.
The UI explicitly labels selected files as not sent and blocks sending while
attachments are selected. Text-only chat remains available after removing them.
Files are not uploaded, embedded into the message text, or saved in chat history.
The mobile chat now adds account-scoped local facts for the wallet, budget,
savings and loaded transaction feed. Unavailable values are explicitly marked
as unavailable; it does not convert them to zero or invent totals. This is a
frontend grounding aid, not a substitute for authoritative server-side
owner-scoped financial context and cross-source calculations.

### Account-context and current verification — 29 November 2026

- Shared account-context guards now reject mismatched owners in authenticated
  API requests and API hooks. Wallet, transaction feed, notification and profile
  repositories already isolate state by account scope.
- Coach conversations and memory are stored under account-specific local keys.
  Important distinction: bearer auth identifies the signed-in TallySpends user,
  not the selected linked financial account. `GET /api/chat/history` currently
  exposes one message stream without a financial-account ID or conversation
  IDs. The client therefore keeps server history out of the selected-account
  local library. Please define a user-authorized account-scoped conversation
  contract, including `all`, wallet and linked-bank IDs, ownership validation,
  history retrieval/deletion, and storage/retention. `/api/chat` currently
  accepts only `{message}`; do not treat a client-supplied label as authorization.
- Dashboard carousel selection changes its displayed backend balance and
  selected Insights route. It does not filter Expenses, Transaction History,
  Analytics or backend Spending Rhythm. Those APIs currently lack a linked
  financial-account selector. Publish account-filtered transaction, analytics
  and heatmap contracts with explicit account ownership and timezone semantics.
- Local Spending Rhythm uses device-local hours for reliable UTC timestamps and
  weekday buckets (not midnight) for date-only/mixed records. The analytics
  heatmap labels use the backend reporting timezone, which may not match the
  device. Return a documented timezone (prefer IANA ID) or UTC bucket semantics
  and specify whether local conversion belongs to the client or server.
- The staged budget failure was reproduced read-only:
  `GET https://tallyspendapi-staging.up.railway.app/api/budgets/current/status`
  with the account 2 bearer token and no JSON body returned HTTP 500. The
  account 2 response body was empty/non-JSON in the sanitized probe; account 1
  returned 404. No credentials or financial values were recorded.
- Expo package mismatches were resolved inside SDK 58. `npx expo install --check`
  is clean and Expo Doctor is 20/20. No SDK downgrade or major Expo upgrade was
  applied.
- Current-budget reproduction: account 2 authenticated GET returned 500, empty
  or non-JSON response, no request body. Account 1 returned 404. Please inspect
  staging server logs for the account-2 failure and provide a sanitized
  correlation ID/error category; do not send credentials or full account
  payloads back to the client.

### Remaining backend contracts for financial intelligence

1. Add ownership-checked selected-linked-account filters to transaction feed,
   analytics summary and hourly heatmap; define `all` versus wallet versus bank
   semantics and pagination/completeness.
2. Provide Mono-sourced transaction/balance data per linked account, refresh
   time, currency, pending/posted state and unlink consent/token revocation.
   The mobile client must not attribute user-wide records to a bank by title,
   source or institution name.
3. Give Coach server conversations explicit account scope, stable conversation
   IDs and scoped list/delete semantics. Validate the linked account belongs to
   the signed-in user. Backend financial context must be authoritative and
   explicitly distinguish wallet ledger, recorded transactions, budgets and
   savings.
4. Fix account-2 `/api/budgets/current/status` HTTP 500. For diagnosis, the
   sanitized request was `GET /api/budgets/current/status`, bearer-authenticated
   staging account 2, no JSON payload; HTTP 500, empty/non-JSON body. Account 1
   returned HTTP 404. Provide sanitized exception/correlation ID, populated
   monthly budget fixture/schema, and repeatable read-only reproduction.
5. Define timezone semantics for analytics hourly buckets: service IANA timezone
   or UTC, date boundary, DST treatment and whether clients convert buckets.
6. Publish verified recipient/transfer classification and internal-transfer
   reconciliation contracts. Do not treat exact account-number equality as
   proof of recipient ownership or successful internal transfer.

## Frontend integration checklist for backend developers

Implementation is paused until the following contracts are confirmed. The
frontend must not add mock success responses or temporary account filters.

### 1. Account-scoped transaction, analytics and heatmap data

- Affected files: `app/(tabs)/expenses.tsx`, `app/transaction-history.tsx`,
  `app/(tabs)/analytics.tsx`, `app/(tabs)/index.tsx`, `app/insights.tsx`,
  `src/transactions/api.ts`, `src/analytics/api.ts`,
  `src/analytics/rhythm.ts`, `src/financialAccountContext.ts`.
- Expected behaviour: All Accounts, Wallet and each linked bank need explicit,
  ownership-checked semantics. Transactions, totals, heatmap and linked-account
  Insights must remain isolated. Pagination, provenance and unavailable states
  must be documented.
- Acceptance tests: switch between two synthetic accounts and confirm no
  cross-account totals or transaction rows; rapid scope switching cannot show
  stale responses; unlink and logout clear or invalidate cached account data.

### 2. Financial-account-scoped Coach history and context

- Affected files: `src/coach/chat.ts`, `src/coach/backendHistory.ts`,
  `src/coach/history.ts`, `components/SmartCoachSheet.tsx`,
  `components/CoachLibraryPanel.tsx`.
- Expected behaviour: conversations need stable IDs and explicit
  All/Wallet/linked-bank scope; list/get/delete must enforce scope and account
  ownership. Server context must distinguish the Wallet ledger, manually
  recorded transactions, budgets, savings and Mono/Bank-sync sources.
- Acceptance tests: create separate Zenith, OPay, Wallet and All Accounts
  conversations; verify cross-scope retrieval/deletion and unauthorized IDs
  fail. No bank response may borrow Wallet or All Accounts facts.

### 3. Budget status and planning mutations

- Affected files: `src/budget/backend.ts`, `src/budget/repository.ts`,
  `src/store.ts`, `components/BackendBudgetScreens.tsx`,
  `app/(tabs)/budget.tsx`.
- Expected behaviour: fix account-2 `GET /api/budgets/current/status` and
  publish an exact budget/category DTO, period, overall update/delete,
  transaction allocation and recalculation rules. Mutation APIs need
  idempotency/reconciliation and actual success/error/readback semantics.
- Acceptance tests: account 1 no-budget 404 and account 2 populated fixture
  200 are repeatable. Interrupted and duplicate writes do not duplicate amounts;
  category deletion uses delete semantics, never zero or omitted state.

### 4. Analytics unavailable data and timezones

- Affected files: `src/analytics/api.ts`, `src/analytics/rhythm.ts`,
  `src/analytics/dashboard.ts`, `app/(tabs)/analytics.tsx`.
- Expected behaviour: confirm null/missing savings contract and label it
  unavailable, never zero. Heatmap must declare IANA timezone or UTC bucket
  semantics, date boundaries and DST conversion responsibility.
- Acceptance tests: absent savings leaves income/expense and health components
  valid. DST/timezone fixtures contain no midnight date-only timestamp or
  unintended hour shift.

### 5. Mono provenance and unlink

- Affected files: `app/linkbank.tsx`, `app/linkedcards.tsx`,
  `src/banking/backend.ts`, `src/banking/useDashboardAccounts.ts`,
  `src/banking/unlink.ts`.
- Expected behaviour: an ownership-checked unlink endpoint and stable external
  account ID. Confirm whether synchronisation stops, Mono consent is revoked,
  history remains and duplicate links return the existing row.
- Acceptance tests: link, duplicate link, successful unlink, failed unlink,
  unauthorized unlink and relink. UI changes only after server success.

### 6. Recipients and internal transfers

- Affected files: `src/finance/intelligence.ts`,
  `src/transactions/classification.ts`, `src/wallet/nameLookup.ts`,
  `app/transfer.tsx`.
- Expected behaviour: verified recipient lookup, exact and likely match
  definitions, source provenance, cross-bank/internal classification and
  authoritative pending/completed/failed reconciliation. Exact account-number
  equality is not proof of ownership or internal transfer success.
- Acceptance tests: verified/unverified recipient, ambiguous account number,
  pending duplicate retry and completed/failed transfer. Reconciliation cannot
  succeed without the server-confirmed state.

### 7. SMS deduplication and collection acknowledgement

- Affected files: `app/automatic-tracking.tsx`, `app/settings.tsx`,
  `modules/tally-sms-reader/`, `src/transactions/smsSync.ts`,
  `src/transactions/tracking.ts`.
- Expected behaviour: backend duplicate key/import acknowledgement and
  authoritative SMS/Manual/Mono deduplication rules. Disabled tracking must stop
  collection/import and logout/account switch must clear account-owned state.
- Acceptance tests: grant/deny/revoke permission, receive synthetic SMS,
  resend duplicates, disable/re-enable and logout. Final merged APK manifest
  and physical receiver delivery remain device acceptance tests.

### Unlinking bank accounts

The live Swagger specification checked on 15 November 2026 exposes only
`GET /api/bank-accounts` and `POST /api/bank-accounts/link` for bank connections.
The supplied contract also has no unlink endpoint. Please provide an authenticated
unlink endpoint for a specific account ID, its success/error responses, and confirm
whether it revokes the Mono connection and stops synchronization. Document whether
the account then disappears from GET or returns with status Disconnected, and what
happens to historical transactions. Enforce ownership from the JWT.

The frontend unlink action is pending this contract; no local-only removal has
been added. Once available, the UI can confirm the selected account, unlink it,
refresh the account list, and move dashboard selection if necessary.

### Dashboard account scope and duplicate-account report

The user reports linking only Zenith but seeing three additional Zenith entries,
PalmPay and GTBank. The dashboard's bank records are obtained from authenticated
`GET /api/bank-accounts`; the local bank catalogue only supplies logos. The UI
now excludes Disconnected records. The response from this user's device has not
been captured, so the cause of the extra records is not established.

Backend follow-up: inspect that user's bank-account rows and request ownership.
Confirm the list is filtered by the JWT user, remove erroneous sandbox seed/link
records after identifying them, and make duplicate Mono links return the existing
account as documented. Include a stable external-account identifier or masked
account number so multiple genuine accounts at one bank can be distinguished.
Do not deduplicate solely by bank name or hardcode Zenith in the frontend.

The selected dashboard card now controls recent activity and Smart Insights.
The wallet uses only its actual ledger (posted totals within the latest 50 rows);
bank cards never inherit the combined transaction feed. Hardcoded food/spending/
savings examples were removed. The current bank list DTO has no transactions.
The 3 December 2026 Swagger now exposes `accountId` on `GET /api/transactions`,
but its ownership/filter semantics are undocumented and the frontend still
requests the unfiltered feed. Until the account mapping is verified and wired,
bank cash-flow stats remain unavailable. Budgets, savings and Ajo similarly have
no bank association; their existing cards show this instead of presenting
personal plan totals as bank data.

Contract tests use synthetic data and mocked transport. They cover concurrent
refresh, rejected refresh, cancellation/logout races, recipient lookup,
integer amounts, transfer persistence/retry, pending/failure, account isolation,
Mono exchange/readback decoding and manual income/expense POST plus GET.
TypeScript and Expo bundle checks do not establish deployed API success.

**Live tests are not completed.** No signed-in device/emulator session or test
credentials are available to this workspace. Signing in on a separate Expo phone
does not give the coding workspace that session. No real HTTP success responses
for Mono linking or manual creation have been captured or sent to the backend.

Next device checks:

1. Sign in, visit Profile repeatedly, and confirm refresh requests stop after a
   rejected refresh. A failed refresh should return to login once.
2. Open the home wallet card, create/reload the account number, add sandbox test
   funds, then refresh balance/history.
3. Pay a second sandbox user after verifying the displayed name. Retry an
   interrupted payment and confirm one debit with the same key.
4. Use backend-supplied sandbox bank details; verify Pending then Completed or
   Failed and the actual balance/ledger. Reopen the app during Pending.
5. Complete Mono Connect and capture redacted POST link/GET list responses.
6. Record one income and one expense using Add; capture their request bodies,
   POST IDs and matching GET records. Do not include JWTs or Mono codes.

Separate remaining integration work: server-backed planning and chat history,
the Youngins approved notice/version, referral/subscription lifecycle and push
delivery/logout token ownership. These are outside this wallet implementation;
the newly supplied PDF should be used for the planning/history adapters.

## Consolidated KYC and wallet UI review

This update supersedes the earlier wallet/KYC UI status above.

### Integration and security review

- The authenticated wallet-verification route is protected by the existing
  authenticated stack. The screen consumes the existing KYC hook and service:
  backend status, session creation, details submission, account readback and
  bounded account-opening polling.
- Dojah `widgetId` and `referenceId` are taken from the authenticated backend
  session response. The staging public key comes from the staging environment;
  if a session also supplies a different public key, widget startup fails
  closed. No static widget ID or provider secret is embedded.
- Dojah success is not treated as proof of verification. Closing or failing the
  hosted widget triggers a fresh authenticated KYC-status request; account
  details are fetched only after backend status reports `done`.
- The WebView permits top-level navigation only to the exact HTTPS
  `widget.dojah.io` origin. The installed WebView implementation opens URLs
  outside `originWhitelist` with the OS instead of calling the app navigation
  handler, so the widget uses a catch-all whitelist and an exact-origin
  `onShouldStartLoadWithRequest` guard. Multiple windows are disabled on Android
  and file access is disabled; non-widget top-level destinations are rejected
  on both platforms. Unit tests cover allowed and rejected origins, schemes,
  host suffixes and URL userinfo.
- KYC form and widget state are owned by an account-keyed screen subtree.
  Switching authenticated owners remounts it, discarding BVN/form/widget state;
  late session responses are ignored and polling stops on unmount. BVN remains
  transient in component state, is validated before submission, is not persisted
  by the service, and is cleared after successful submission. Verified names
  are sourced only from backend KYC status, not copied from submitted values.
- Account-read errors now surface in the screen instead of being silently
  swallowed. The two unused-symbol lint findings were removed.
- Mono remains statically wired through the environment-selected public key,
  native `MonoProvider`, authenticated authorization-code exchange and linked
  account readback. The approved test key is staging-only; no production test
  key or fallback is configured. No native Mono Connect session was run.
- `RECORD_AUDIO` was confirmed unnecessary: the app uses Expo Camera for QR
  scanning and photo capture, with no audio-recording API. The camera plugin
  option disables Android audio recording, the permission is removed from the
  app permission list, and `android.blockedPermissions` prevents transitive
  manifest additions. Resolved prebuild config confirms camera remains
  permitted and audio is omitted/blocked. The final merged APK manifest still
  requires post-build inspection.

### Validation in this review

- `npm run typecheck`: passed.
- Complete CommonJS regression suite: 287 passed, 0 failed.
- Targeted ESLint on the KYC screen, KYC hook/service, Dojah helper and wallet
  API: passed with no findings.
- Expo Doctor: 20/20 checks passed.
- Expo prebuild configuration: staging app config parses; CAMERA is retained
  and RECORD_AUDIO is omitted and blocked.
- EAS profile assertions: `staging` extends the internal `preview` APK profile,
  uses the staging API and approved provider public keys; `production` retains
  its separate production API and does not inherit staging provider keys.
- The Expo SDK 54 docs URL now redirects to the current SDK 58 documentation;
  this repository declares Expo `~58.0.26`. No SDK change was made.
- No APK/EAS build, KYC submission, money movement, OCR upload or production
  request was initiated during this review.

### Outstanding blockers and readiness

- The previously recorded authenticated, read-only tests for both synthetic
  accounts remain the latest live account results. Login/refresh, profile,
  wallet reads, KYC status and transaction-feed reads passed; both feeds were
  empty, so direct cross-account transaction-object access remains
  inconclusive. This review did not repeat those requests.
- OCR upload remains blocked until the backend confirms the multipart field,
  allowed MIME/filename and size, response schema/status, and rate-limit header
  format. No receipt was uploaded.
- New KYC submissions remain blocked until the backend resolves the BVN
  identity-binding discrepancy. Existing KYC status/session paths were reviewed
  statically; no new KYC application was created.
- Wallet movement, including P2P and external-transfer sandbox cases, still
  requires separate approval of the exact test, recipient, amount and
  idempotency key.
- Historical checkpoint: no signed APK had been generated and EAS CLI was not
  available at that time. The later cached CLI check still did not inspect
  remote EAS environment variables, signing credentials or project ownership;
  do not infer readiness from `eas.json`.
- The earlier recommendation to wait for explicit APK approval was superseded
  by the later one-build authorization. The current build is nevertheless
  blocked because the inherited remote `preview` environment and signing are
  unverified, and local Android SDK/ADB/Gradle are absent. No source upload or
  build was performed.
- After an approved internal APK build, install it on a real Android device to
  verify the merged manifest and backup exclusions, SecureStore cold start and
  account switching/logout, Dojah WebView/session behavior, SMS receiver
  delivery and opt-out, Android assets, and the extracted-bundle credential
  scan. SMS behavior and Play policy compliance are not proven by static checks.
- External VAPT remains outstanding and should include the installed APK,
  authenticated backend authorization evidence, account-object isolation and
  provider integration results. No backend source audit or external penetration
  test was performed.

## Android remediation — 28 November 2026

User approved remediation after the focused assessment. See `ANDROID_REMEDIATION.md` for the consolidated register and `ANDROID_ROUND_2_CHECKLIST.md` for device acceptance and separate-approval gates. These entries supersede historical claims that transaction DELETE/account deletion endpoints do not exist, or that all OCR contract details are unknown.

Implemented in source: SMS Settings entry and status/consent controls; account-bound encrypted native queue and bridge v2; shared cancellable imports and visible cleanup failures; independent planning errors/nullable unavailable balance; manual transaction edit/delete with source checks and readback; financial refresh after mutations; expense entry from budget detail; interrupted-tour recovery; circular actual-account carousel; notification route/owner/privacy/local-cleanup safeguards. Mono upgraded from 2.2.0 to exact 2.4.0 after reviewing publisher metadata and package API. No new native dependency or Expo downgrade.

Historical note from this earlier checkpoint: the first deletion integration did not erase every owner-scoped cache or SecureStore PIN. The later account-deletion cleanup update above supersedes that status with owner-scoped cleanup and mocked tests; no deletion request has been executed. Wallet/provider closure, balance and pending obligations, retention, cascade behavior and preflight remain undocumented. Coach financial grounding and cross-source deduplication remain backend acceptance items. FCM credentials/Android Firebase config and server token revocation are not configured by this change.

Live staging evidence: login/refresh/profile/wallet/ledger/account/KYC-status/transaction reads passed for both configured synthetic accounts. Account 1 budget status returned expected 404; account 2 budget status returned HTTP 500. Savings/Ajo/wallet decoders passed for both. The two failing assertions in the runner are the status and decoder consequences of ONE backend budget failure. Result: 33 passed, 2 failed. Available cross-account transaction GET probe returned 404; no mutation-authorization claim is made. No response bodies, credentials or balances were logged. Backend owner must investigate the account-2 budget-status error. No shared account record was created/edited/deleted.

SMS native module resolves in Expo autolinking. Introspected manifest has RECEIVE_SMS and the BROADCAST_SMS-guarded receiver with exported=false; backups disabled; RECORD_AUDIO has tools:node=remove; legacy storage permissions are capped at SDK32. This is generated configuration evidence, not the final merged APK manifest or proof of physical receiver delivery. Bridge v2 requires a new Android binary; legacy native clients cannot upload through the new coordinator. Seven-day queue expiry runs on queue processing, not a scheduled background erasure guarantee.

At this earlier checkpoint, no EAS build, deployment, push to main, payment test, KYC submission, account deletion or production access had been performed, and APK generation was still approval-gated. The later user-authorized staging build status is recorded at the top of this handoff: no APK was generated because local Android tooling and verified remote EAS environment/signing were unavailable. KYC still requires backend coordination; VAPT readiness and public launch remain blocked by unresolved critical items.

### Validation completed for this remediation

- Full automated regression: **298 passed, 0 failed** (Node test runner, explicit staging API origin). New coverage includes SMS single-flight, withdrawal and cleanup failures, permission/account isolation, complete per-message acknowledgement, manual mutation guards/unknown results, partial planning failures and notification navigation. Legacy planning fixture suites remain tests of isolated models, not evidence of backend product capabilities.
- TypeScript validation: passed. Targeted ESLint across changed application modules: **0 errors, 0 warnings**; final tutorial/tracking edits also checked separately. `git diff --check` passed.
- Android export: successful using staging profile public environment values with dotenv loading disabled. No native APK was built. Export location: `.expo/readiness/android-final` (ignored).
- Expo Doctor: **18/20**, not 20/20. React Native Directory metadata check failed with an unexpected remote response. Version check recommends Expo `~58.1.0` over installed `58.0.26` plus eight patch updates: crypto, dev-client, file-system, image, notifications, router, sharing and splash-screen. No blanket fix, forced install or downgrade was applied. Reconcile these recommendations before the release build.
- Release inspection verifies staging origin, EAS exclusions and absence of tracked local credential config. Source/export scanning compares the two local synthetic passwords and PEM private-key markers without logging them. The final scan checked **311 source/export files** and found **0** matches using `node scripts/check-release.cjs`. This targeted scan is not a substitute for an independent secret audit of Git history or previous APKs.
- No adb/Kotlin compiler was available through PATH; no native receiver compilation/delivery or physical layout acceptance was performed. Native/API/provider/device items in the register remain explicitly pending.
- Live staging: **33 passed, 2 dependent failures** from the single account-2 budget-status HTTP 500. No automatic production fallback, money movement, new KYC application, destructive account deletion, deployment or EAS build.

### Final consolidation — 29 November 2026

The latest local checks supersede earlier historical counts above:

- Full Node regression suite: **305 passed, 0 failed** with the staging API origin explicitly configured; the suite uses local fixtures/mocks and was not a live API test.
- Swagger audit follow-up: **307 passed, 0 failed** after adding account-deletion and Swagger reconciliation coverage.
- `npm run typecheck`: passed.
- `npx expo install --check`: dependencies up to date.
- `npx expo-doctor`: **20/20**.
- No APK was generated in this consolidation. The candidate remains not ready for a complete cross-account regression because Expenses, Transaction History, Analytics and Spending Rhythm are not linked-account filtered; Coach server history is user-wide; and SMS merged-manifest/receiver behavior lacks installed-device evidence. See `ANDROID_REMEDIATION.md` for the acceptance checklist and UI tasks.
- The sanitized budget failure remains: account 2 `GET /api/budgets/current/status`, bearer-authenticated staging request, no body, HTTP 500 with empty/non-JSON response; account 1 returned 404. This needs server-side logs and a read-only reproduction.

### Latest Swagger reconciliation — 29 November 2026

The latest staging Swagger was retrieved successfully from
`https://tallyspendapi-staging.up.railway.app/swagger/v1/swagger.json`.
It documents 69 HTTP operations across 60 paths.

Frontend source references 58 of those operations; 11 operations have no direct
source-route reference. The Swagger explicitly includes
`POST /api/users/me/delete` and `DELETE /api/bank-accounts/{id}`.

Corrected findings:

- Account deletion was not missing from the latest Swagger.
- Bank unlink was not missing from the latest Swagger.
- Manual transaction PATCH/DELETE are documented and have source-level guards.
- Savings and Ajo endpoints exist and live reads passed.
- `/api/transactions` has no `accountId` query parameter and `/api/analytics`
  has no account scope parameter. These remain consolidated/user-wide APIs
  until the backend publishes account-filter contracts.
- Smart Coach history remains user-wide in the documented contract.
- Account 2's budget-status 500 remains a genuine live staging failure.

See `SWAGGER_API_AUDIT.md` for the complete endpoint matrix and
`ANDROID_REMEDIATION.md` for reconciled launch and device gates.

### Final regression cleanup and Android preparation

- The carousel failures were implementation defects: the animated component
  dropped circular sentinel cards despite existing wraparound tests and the
  earlier remediation record. Sentinel copies, wraparound controls and settle
  recentering are restored without removing the card-motion animation.
- The legacy receipt-parser fixture was renamed to
  `src/utils/receiptParser.fixtures.ts`; the CommonJS wrapper still runs its
  assertion function, while default Node test discovery no longer treats the
  TypeScript fixture as a runnable test.
- At this earlier checkpoint, the complete local Node suite had **331 passed,
  0 failed**. TypeScript, Expo package compatibility, Expo Doctor (**20/20**),
  Android bundle export and iOS bundle export all passed. This count is
  superseded by the latest **340 passed, 0 failed** run at the top of this
  handoff. These checks use local fixtures/mocks and are not staging mutation
  tests.
- Resolved Expo configuration: SDK 58, package `com.ballerdict.TallySpends`,
  CAMERA and RECEIVE_SMS declared, RECORD_AUDIO blocked, and
  `allowBackup: false`. Expo native dependencies include legacy
  READ/WRITE_EXTERNAL_STORAGE permissions capped at API 32. The source SMS
  receiver plugin config exists, but merged APK manifest and physical receiver
  behavior remain unverified.
- No APK was generated. Staging EAS signing, final manifest, physical testing,
  provider verification and the backend-blocked account/Coach scopes remain
  outstanding and require their own approval or backend evidence.

### P2P transaction visibility — 3 December 2026

The current staging Swagger lists `POST /api/wallet/send`,
`GET /api/wallet/transfer/{idempotencyKey}`, `GET /api/wallet/ledger?limit=`,
and `GET /api/transactions`. The transaction-list operation now documents an
`accountId` query parameter; the 29 November note above saying otherwise is
superseded. Swagger publishes no response schema for these wallet or
transaction operations, so it does not establish whether a successful P2P
payment is durably represented in the transaction list, only in the wallet
ledger, or in both.

Confirmed frontend issue: payment settlement refreshed wallet state but did not
invalidate the separate 30-second transaction-feed cache. The transfer flow now
forces a backend transaction-feed refresh alongside wallet refresh when a
payment reaches a terminal result or first becomes pending. This uses the
existing server feed; it does not create a local transaction record. A fresh
feed will make a transfer visible only if the backend has persisted and returns
it.

No P2P mutation or authenticated staging transaction read was performed.
Therefore, a missing backend record and the end-to-end display of recipient,
sender, reference, status, and timestamp remain unverified.

Backend contract needed to complete the remaining requirements:

- Persist every wallet P2P transfer in `GET /api/transactions`, including its
  direction/type, amount, counterparty display name, stable reference, UTC
  timestamp, lifecycle status (pending, completed, failed, reversed), and
  wallet/account identifier. Document pagination and which terminal states are
  included.
- Define and verify `accountId` semantics and which wallet/account identifiers
  it accepts. Swagger exposes this query parameter, but does not document its
  ownership/filter behavior or the wallet account ID mapping; the frontend
  currently requests the unfiltered list. Document how All Accounts is
  composed.
- Provide a stable transaction identity/reference shared with wallet ledger
  rows so clients can deduplicate mirrored records without matching on amount,
  description, or timestamp.
- Mark same-user account-to-account transfers authoritatively (including both
  legs or a canonical transfer record) so consolidated income, expense
  analytics, and Smart Coach can exclude internal movement without hiding
  external P2P activity.
- Define reversal semantics and status transitions consistently across the
  send/status response, wallet ledger, transaction list, analytics, and
  idempotency lookup.

### KYC physical iPhone failure — 3 December 2026

The current staging Swagger lists `GET /api/wallet/kyc`,
`POST /api/wallet/kyc`, and `POST /api/wallet/kyc/session`. All three require
Bearer authentication. Swagger documents HTTP 200, 401 and 429 for these
operations but provides no response schemas. The KYC POST request schema
contains BVN, address, phone, and identity fields; the session operation has no
documented request body. The frontend expects session HTTP 200 with
`widgetId`/`referenceId` and optional app/public-key fields. It also accepts
HTTP 202 as account-opening progress, which the current Swagger does not list.
This gap prevents verifying fresh-session response compatibility from Swagger.

Confirmed frontend lifecycle defect: the Dojah `success` callback was treated
as a close event. The close handler immediately queried KYC status and displayed
“The identity check did not complete” whenever the backend still returned
`nextStep: verify_identity`, even though that is a valid pending state. Any
WebView HTTP error was also treated as fatal and dismissed the widget. The flow
now treats success as a submission signal, ignores its immediate follow-up close
once, records HTTP errors without dismissing the widget, and rechecks status on
native load errors. Backend stage progression closes the widget automatically;
a bounded poll timeout remains recoverable. Transient status-read failures are
retried, and unchanged identity status is described as pending rather than
failed. Explicit user close remains available.

Privacy-safe `[KYC_DIAGNOSTIC]` events now include endpoint, HTTP status,
allowlisted machine/error codes, backend next step, widget lifecycle event,
WebView error/status code, and poll attempt. They do not include response
bodies, BVN, email, session/reference IDs, keys, or WebView URLs. Automated
tests capture representative 200/202/400/503 paths and verify that session and
identity values are not logged.

No authenticated staging session creation, fresh identity submission, or
physical iPhone log capture was available in this investigation. Thus the
specific device's Dojah HTTP failure, actual session response, actual backend
machine code and staging-provider configuration remain unverified. Reproduce
on the iPhone and collect only `[KYC_DIAGNOSTIC]` lines to confirm those
environment-specific details; do not capture authorization headers or
identity/session values.

### Dojah loading blocker investigation — 3 December 2026

Inspected the existing uncommitted KYC implementation before editing. The KYC
screen/helpers are untracked, so Git cannot reconstruct Copilot's intermediate
versions or establish the hostname used by the original iPhone failure.

Confirmed cause of the current logo-only page: HTTPS GET widget.dojah.io returns
an HTML placeholder with a favicon. It ignores widget_id/reference_id query
parameters and only calls Connect.setup/open for a hardcoded, unrelated client
hostname. This is the SDK script host, not the hosted session launch page.
identity.dojah.io and widget.dojah.io resolve and are reachable over verified
HTTPS from this machine; kyc.dojah.io does not resolve. The original device DNS
failure cannot be declared resolved without its original URL/device retest.

Use the hosted identity.dojah.io flow with backend-issued widget_id and
reference_id. Do not pass Connect SDK app/key options as hosted-link query
parameters. Public-key mismatch still fails closed when both configurations
supply one; hosted links themselves do not require a public key. No flow ID is
hardcoded and staging/production API selection is unchanged.

Restored exact HTTPS navigation validation and a restricted origin whitelist;
file access remains disabled, mixed content is forbidden and media capture
prompts for consent. Resource fetches are not filtered by the navigation guard.
The bridge now listens without replacing window.postMessage and forwards only
lifecycle fields. Initialization has a 30-second deadline until visible form
controls appear (a readiness heuristic, not verification evidence). DNS, main
HTTP, script/runtime and renderer failures display an in-modal retry action.
Retry remounts the same backend session; closing and reopening obtains a fresh
session. Safe-area padding remains intact.

Polling timeout no longer forcibly closes a form while the user is capturing
identity evidence. Submission restarts bounded status polling; only backend
nextStep advances the flow. Callback suppression survives React rerenders.
Transition to opening_account retains account polling after widget dismissal.

Live staging checks: both configured test accounts authenticated and GET KYC
returned HTTP 200. Session creation returned HTTP 409 for both; the second
account explicitly returned nextStep done / already_verified. No fresh widget
ID or session could be obtained from these accounts. The backend team must
provide an eligible staging user and confirm its published Dojah flow belongs
to staging, plus reference correlation and verified webhooks. Do not reset KYC
or use production IDs to work around this. Full iPhone/Android camera capture,
provider resources/redirects, and successful webhook-driven completion remain
unverified. Current native configuration disables microphone access; a flow
requiring audio/video needs an intentional permission configuration update and
a later native build (none performed here).

References checked:
- https://docs.dojah.io/api-reference/hosted-flows-easyonboard/launch-a-flow.md
- https://docs.dojah.io/api-reference/hosted-flows-easyonboard/how-hosted-flows-work.md
- https://docs.dojah.io/api-reference/widget-sdks/react-native.md
- https://docs.dojah.io/changelog/api_changes (hosted identity URL example)
- Expo v54 URL currently redirects to latest; read the sdk-54 archived
  docs/pages/versions/v54.0.0/sdk/webview.mdx from expo/expo as well.

### BVN to facial liveness: embedded context fix (3 December 2026)

Confirmed root cause in installed react-native-webview/src/WebViewShared.tsx:
non-whitelisted origins invoke Linking.openURL BEFORE the application's
onShouldStartLoadWithRequest. The previous identity-only whitelist sent a
cross-origin liveness iframe into Safari. The app has no explicit verification
browser launch; its only explicit Linking.openURL here is the support mail link.

Provider evidence inspected directly (public resources, no identity submitted):
- https://docs.dojah.io/api-reference/widget-sdks/react-native.md explicitly
  documents the hosted WebView fallback as well as the separate native SDK.
- The current identity.dojah.io application loads
  https://liveness.dojah.services/active_liveness/sdk/liveness.js.
- That SDK embeds /active_liveness/embed?host=https%3A%2F%2Fidentity.dojah.io,
  delegates camera/microphone/autoplay, checks message origin AND frame source,
  and sends reference/configuration via al-embed-config after al-embed-ready.
- The embed HTML emits the exact reported message after 15 seconds without
  parent configuration. Opened in Safari, window.parent === window, so the
  readiness message never reaches the identity page. This is a broken iframe
  handoff, not evidence that Dojah requires a separate browser.

Implementation now includes precisely the identity and liveness HTTPS origins
in the native whitelist. The navigation predicate permits the liveness embed
path only as a child frame with the identity host parameter and trusted parent
when provided. Top-level liveness, wrong paths, ports, credentials, lookalike
hosts and foreign parent contexts are rejected. Popups/target=_blank are caught
by onOpenWindow and fail visibly rather than flattening a context-dependent URL
or launching it externally. The provider-created iframe and exact URL remain
untouched; no tokens are copied, reconstructed or logged, and no browser return
protocol is invented. The provider retains its bounded handshake/run timers.

DOM storage remains enabled; Android third-party cookies are explicitly enabled
for the embedded provider. Native shared-cookie import is disabled. This does
not copy Safari cookies or bypass iOS tracking restrictions. The provider's own
postMessage configuration channel remains intact. Only identity-page lifecycle
messages reach the native bridge; al-embed-complete is left to Dojah, never used
as proof of verification. Added the hosted page's connect.account.success,
connect.widget.close and connect.account.error lifecycle names so success also
restarts backend polling after a long capture.

Camera capture stays inline with user prompts. Added iOS microphone usage text
and Android RECORD_AUDIO, removing the previous explicit audio block, because
the served SDK documents microphone delegation for advanced-v3 liveness.
Expo config introspection confirms camera/microphone Info.plist values and both
Android permissions after plugins run. No prebuild or binary build was run.
Native permission changes require a later development/production binary; Expo
Go uses its own native permissions. Dojah's separate native SDK cannot run in
Expo Go; that limitation should not be confused with the documented hosted
WebView fallback used here. Real-device WKWebView capture still needs testing
on the installed app, including denied/re-enabled camera/microphone access.

BVN-only identity requirements, unique user-entered staging phone submission,
API environment selection, session/reference generation, safe areas, and
backend-authoritative progression are unchanged. No NIN flow was introduced.
Dojah's dashboard docs allow Government Data and Liveness steps; backend/Dojah
owners must confirm this published staging flow selects BVN, enables the intended
liveness mode and matching rules, and correlates verified webhooks to the same
reference. The public identity deployment itself selects liveness.dojah.services;
the frontend must not substitute liveness-test based on the TallySpends API URL.
Sandbox REST test data does not prove the hosted flow's enabled engine, account
entitlements or camera behavior. Do not replace the unique staging phone with a
provider sample number.

Validation: 58 focused Dojah/KYC/wallet tests passed, including the installed
WebView dispatcher's ordering and no external open for the real embed URL,
strict child-frame navigation, popup errors, lifecycle aliases, session source
preservation, permission prompts, and existing backend progression tests.
TypeScript validation passed. A fresh eligible staging identity and real-device
BVN-to-camera-to-webhook completion remain required; previous local staging test
accounts were already ineligible for fresh sessions. No APK, deployment or push.
### Navigation rejection investigation: evidence required (3 December 2026)

Correction to the earlier history limitation: these KYC files are untracked on
main, but git log --all exposes saved agent-checkpoint commits. Inspected the
available snapshots without reverting any files:
- bf37bcd (26 Nov): widget.dojah.io origin whitelist and exact-origin handler.
- 484766d / 7774bc8 / a6b8a64: wildcard native whitelist plus exact-origin guard.
- 422f002 / 57286f4 / 190c139 / 64a1d1a (3 Dec): wildcard native whitelist,
  no onShouldStartLoadWithRequest; multiple windows disabled. All use the old
  widget.dojah.io launch host. These are historical implementations, not proven
  successful BVN-to-liveness builds. No successful-run identifier was supplied.
- Current workspace: identity hosted launch; two explicit native origins;
  isDojahNavigationAllowed with exact liveness path, host query, frame and parent
  checks; explicit popup failure. These restrictions were added in the preceding
  assistant turns, after checkpoint 64a1d1a, and are not a main-branch commit.

Exact error source: IdentityWidget's onShouldStartLoadWithRequest calls fail
when the navigation predicate rejects. This is distinct from the popup error.
The current predicate is responsible for this app-generated error. Which
predicate condition rejected the actual device request is NOT established.
Existing diagnostic code omitted navigation destinations/frame metadata. No
matching navigation or KYC diagnostics were found in available .expo log files.
It would be incorrect to claim that the latest blocked URL was the previously
observed liveness embed, about:blank, an alternate provider path, or a popup.

This iteration deliberately does not change navigation acceptance. It adds
webview_navigation_blocked diagnostics and selectable on-screen Support details:
scheme, hostname, static/redacted path, rejection reason, frame flags and a
sanitized parent. Queries, fragments, URL userinfo and unknown path components
are omitted/redacted. Opaque data/blob/file payloads are never logged. Reasons
separate origin, credentials, frame metadata, path, host parameter, and parent
checks. Popup failures are separately identified. No raw URL should be shared.

Official Dojah React Native guidance still documents hosted WebView fallback.
Previously inspected provider SDK establishes its cross-origin embedded
handshake, but does not establish which navigation this device now rejects.
The next required evidence is one fresh failed run's Support details or the
webview_navigation_blocked record, plus a known-good build/commit if available.
Compare that specific navigation with the provider source before adjusting the
policy. This is instrumentation and history investigation, NOT a claim that the
BVN-to-camera regression is restored or end-to-end verified.

Validation: 60 focused Dojah, diagnostic-redaction, KYC lifecycle and wallet tests
passed; TypeScript validation passed. Backend-authoritative progression, safe
areas, BVN-only requirements, phone submission and environment configuration
were left intact. No APK build, deployment, push, or unrelated revert.
## Spendable budget buckets (2026-12-05)

The active routes /budgetspending, /add-budget and /budget-details now use
components/BucketScreens.tsx. Creation is purpose -> amount with frequency/dates
-> source -> review. One-time (optional end), daily, weekly, biweekly, monthly and
custom periods are independent per bucket;
multiple allocations in the same category are supported. Periods are inclusive,
are not automatic funding schedules, and do not create savings-style locks.

Current integration status: DRAFT ONLY. The repository exposes monthly
category-limit APIs, wallet payments without a bucket source, savings contribution
tracking, and read-only linked-bank balances. None provides atomic bucket funding
or a spendable bucket ledger. No new HTTP endpoints have been assumed. The
production bucketService returns no financial snapshot and rejects execution.
The four action panels cannot submit payments or money movement. Pay recipient
selection/verification remains to be wired when a bucket payment API exists.

Implemented:
- Account-scoped, validated, serialized unfunded draft persistence, editing and
  deletion. Failed writes do not navigate to success. Account deletion removes
  ts_bucket_drafts_v1_<encoded owner>. Drafts are local to this device.
- Separate MoneyBucket/BucketSnapshot/BucketEntry financial types, integer-kobo
  validation, source/period metadata, balance guards, and batch allocations for
  a future Coach plan. No AI feature or synthetic financial data.
- Simple Total Budget Money and remaining cards, activity by bucket, four action
  panels, main Budget preview and Home carousel using the new model.
- Existing monthly limits remain unchanged and readable under Existing spending
  limits. They are NOT migrated into funded money or included in bucket totals.
  Savings, Ajo and the actual wallet payment flow are unchanged.
- Read-only external attribution proposals require a canonical server transaction
  ID; repeats are ignored and multiple matching buckets require a choice. Snapshot
  validation rejects repeated debit attribution and pay/import double entries.
  The transaction feed does NOT currently execute these proposals or change money.

Required backend contract (see src/budget/bucketService.ts and buckets.ts):
1. An authenticated read of free wallet balance AFTER reservations, revision,
   funded buckets, posted activity and a complete debit-attribution index.
   Define fundedKobo as total funding/move-in credits for the progress indicator;
   availableKobo is the authoritative spendable remainder, not a category limit.
2. Atomic create-and-fund (including a batch), add, move and release. Validate
   ownership, source availability, positive integer amounts, revision and funds
   under database locks. Move updates both buckets or neither. Release returns
   funds to the free wallet. Ending a period must not discard unspent money.
3. Pay accepts the existing user/bank PaymentDraft plus a bucket ID and must
   reserve/settle the bucket and wallet together. Reuse verified recipients,
   validatePayment and transfer PIN authorization. Do not pay through the normal
   wallet API and attempt a separate best-effort bucket deduction.
4. A durable idempotency key per operation, body binding, pending/rejected/completed
   status lookup and a committed snapshot only on completion. Enforce uniqueness
   on (owner, idempotency key). Before enabling the client, wire an account-scoped
   durable pending-operation journal, persist before sending, resolve uncertain
   responses by the ORIGINAL key, and handle process restarts/account switches.
5. Canonicalize wallet payments, SMS imports and bank-sync records to the same
   underlying transaction before attribution. Enforce a database unique constraint
   on (owner, canonical transaction ID) for bucket debits, regardless of import
   source or idempotency key. Replays return the existing attribution. Concurrent
   imports must not create a second debit. Refunds/reversals need separate linked
   entries rather than deleting the original debit identity.
6. External attribution is a ledger adjustment, NEVER another payment request.
   Resolve source compatibility and reservation reconciliation on the server.
   A previously settled wallet payment must not debit wallet money again; a
   transaction on a different external account needs an explicit reconciliation
   policy. Do not infer transaction identity from amount/date/category.
7. Once implemented, validate snapshots, wire BucketGateway through useApi, refresh
   the wallet/transaction feed after settled operations, and enable real confirm
   buttons only when capabilities and normal transfer authorization are present.

Verification: TypeScript plus focused domain, storage, screen-callback, account
cleanup, monthly-limit, Savings/Ajo, transaction-feed and wallet tests were run.
Tests use isolated fixtures only. Native device layout/gestures and end-to-end
financial operations are not verified by the callback harness.

Planning interaction update (2026-12-05): the navbar and shared planning tabs now
support horizontal drag selection with animated indicators. Budget frequency is
on the amount stage and its keypad, with one-time optional end dates. Successful
Budget draft, Savings and Ajo creation dismisses to the corresponding list.
Selection feedback uses expo-haptics and a bundled 25ms WAV through expo-audio
58.0.12. Existing development clients need a native rebuild for audio; the optional
module guard retains haptics without crashing older clients. Silent mode, reduced
motion for visual transitions, and background audio cleanup are respected. Native
layout, swipe feel, hardware haptics and audible levels still require device QA.
