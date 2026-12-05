# Android Testing Round 2

## Run record

- Build profile: `staging` (internal APK; build not generated)
- APK version / build ID: Not generated (build tooling unavailable)
- APK SHA-256: Not available
- Device / Android version: Pending
- Tester / date: Pending
- Staging synthetic account fixture: Pending
- Backend build / deployment: Pending
- Overall status: BLOCKED — no APK was generated; physical testing cannot start.

Use only authorized staging accounts and synthetic data. Do not submit a real
BVN, move money, delete an account, access production, or change provider
configuration. Mark each case `PASS`, `FAIL`, `BLOCKED`, or `PENDING` and record
the app/backend build, device, steps, sanitized result and evidence. Never record
passwords, tokens, BVNs, account numbers, receipt contents or private credentials.

## Previously failed or blocked features

| ID | Test | Expected behavior | Status | Result / evidence |
|---|---|---|---|---|
| R2-01 | Complete first-time signup and unlock | Eligible new account sees the guided-tour offer once after authentication; existing users are not enrolled automatically. Dashboard entrance finishes before the offer overlays it. | PENDING | |
| R2-02 | Start, advance and finish the first-time app tour | Targets are visible on the intended screens; each step advances; completion persists after relaunch and does not reopen automatically. | PENDING | |
| R2-03 | Interrupt and resume the app tour | Backgrounding, locking or closing preserves the last saved step; return resumes safely without restarting account setup. | PENDING | |
| R2-04 | Skip and later replay from Settings | Skip persists dismissal. Settings > Replay app tour starts at step 1 on the current signed-in account; replay does not reset onboarding or another account's progress. | PENDING | |
| R2-05 | Switch authenticated accounts during/after a tour | No tour, saved progress, financial display or tutorial target from the previous account appears for the next account. | PENDING | |
| R2-06 | Explicit section-guide launch | Section guides remain closed unless explicitly requested, then start on the selected section and persist completion independently. | PENDING | |
| R2-07 | PIN success with dashboard animation | The sixth digit authenticates once, opens the guarded dashboard, and does not crash, skip authentication, display stale balances or show a tutorial over the entrance animation. | PENDING | |
| R2-08 | Interrupted, wrong, biometric and relock paths | Wrong/cancelled PIN or biometric does not unlock; background/lock hides protected content; valid authentication returns to the correct screen. | PENDING | |
| R2-09 | SMS consent, receipt and import | SMS access is requested only after explicit consent; denial leaves tracking off; allowlisted eligible synthetic bank alerts queue/import once; logout/account switch clears ownership-bound queue. | PENDING | |
| R2-10 | Budget screen with unavailable status | A budget error remains visible and retryable; savings/Ajo/wallet screens remain independently usable and no missing value is displayed as zero. | BLOCKED | Backend account-2 `GET /api/budgets/current/status` HTTP 500 is unresolved. |

## Newly integrated features requiring physical verification

| ID | Test | Expected behavior | Status | Result / evidence |
|---|---|---|---|---|
| R2-11 | Upload profile JPEG, PNG and WEBP | Each supported actual image uploads as multipart field `file`; unsupported/malformed/over-5-MB images are rejected with clear guidance; backend-returned URL is displayed after profile refresh. | PENDING | |
| R2-12 | Avatar upload progress, timeout and retry | Upload state is visible and account-scoped; uncertain network outcome prompts profile refresh before retry; no duplicate or cross-account avatar appears. | PENDING | |
| R2-13 | Remove avatar and edit profile | Empty `avatarUrl` removes the image; invalid URL/currency is blocked locally where possible; backend remains authoritative; valid currency is a three-letter code. | PENDING | |
| R2-14 | Receipt camera capture and gallery selection | JPEG/PNG receipt within 4000 × 4000 pixels is converted to EXIF-free JPEG, compressed to at most 1 MB, and uploaded securely using exactly one `file` field. | PENDING | |
| R2-15 | OCR response and manual correction | Merchant, amount, date, category and supported line items populate only when extracted; uncertain/missing information stays editable and is never invented. | PENDING | |
| R2-16 | OCR failure, cooldown and retry | Backend error messages are understandable; timeout/rate limit do not trigger automatic repeat requests; user can retry when allowed or enter details manually. | PENDING | |
| R2-17 | Save scanned receipt once | Review opens manual transaction entry; rapid repeated taps cannot create duplicate expense submissions; authenticated user and selected financial account remain intact. | PENDING | |
| R2-18 | Duplicate-BVN error display | With an authorized synthetic fixture only, `details_rejected` displays the exact backend message. Do not submit a live or real BVN. | BLOCKED | Requires separate authorized synthetic staging negative fixture. |
| R2-19 | Camera/gallery permission denial and recovery | Camera permission supports receipt capture; photo selection works through the platform picker; denial leaves the app stable and offers a clear recovery route. | PENDING | |

## Account deletion cleanup (mocked only; no destructive device request)

| ID | Test | Expected behavior | Status | Result / evidence |
|---|---|---|---|---|
| R2-26 | Confirmed deletion cleanup and restart fencing | A mocked successful response clears only the deleted owner's session, PIN/biometric credentials, caches and pending work; drains/fences in-flight writes; preserves another account and device preferences. Rejected confirmation causes no cleanup. | PASS | 9 deletion-focused mocked regression tests passed; the actual endpoint was not called. |

## Previously working behavior to regression-test

| ID | Test | Expected behavior | Status | Result / evidence |
|---|---|---|---|---|
| R2-20 | Password login, token refresh and sign-out | Secure authenticated flow works; expired credentials do not expose protected routes; sign-out clears the active session. | PENDING | |
| R2-21 | Dashboard account carousel | Wallet and linked bank card labels/balances match the selected backend account; unavailable bank activity is not replaced with another account's data; swiping and previous/next controls wrap at both ends without stale selection. | PENDING | |
| R2-22 | Theme, large text, reduced motion and rotation | Theme remains consistent; reduced motion avoids entrance animation; rotation/text scaling does not trap controls or hide the tour card. | PENDING | |
| R2-23 | Manual transaction create/edit/delete UI | Confirmation/readback behavior remains intact; imported or ledger records are not presented as editable manual expenses. Do not use real financial mutation fixtures. | PENDING | |
| R2-24 | Wallet/KYC status read-only screens | Status, pending and provider-unavailable states display without submitting KYC or moving funds. | PENDING | |
| R2-25 | Notification routing and logout cleanup | Only allowlisted routes open after unlock; logout does not retain the prior user's notification token or private content. | PENDING | |

## Backend-blocked acceptance

| ID | Test | Required backend evidence | Status | Result / evidence |
|---|---|---|---|---|
| R2-B01 | Account-specific transactions, analytics and Spending Rhythm | Published owner-checked linked-account filter, stable account IDs, pagination/provenance and timezone/DST semantics. | BLOCKED | Not in current API contract. |
| R2-B02 | Account-specific Smart Coach context/history | Server-enforced financial scope and conversation list/get/delete semantics; no cross-account history. | BLOCKED | Current chat request/history has no financial-account scope. |
| R2-B03 | Populated budget and status | Fix and explain account-2 HTTP 500; provide sanitized correlation/error and populated synthetic fixture. | BLOCKED | |
| R2-B04 | Account deletion lifecycle | Document password reauthentication, success response, preflight, pending/outstanding-balance rules, wallet/bank/provider closure, retention and revocation. No delete request in this round. | BLOCKED | Frontend cleanup is implemented and mocked. Swagger confirms `{ password }` and HTTP 200/401/429 only; response body, cascade, closure, balance and retention semantics remain unspecified. |
| R2-B05 | Cross-source deduplication / transfer reconciliation | Authoritative Mono/SMS/manual provenance, idempotency, transfer and pending-status reconciliation contract. | BLOCKED | |

## Provider, distribution and operational blockers

| ID | Test | Required provider/operational evidence | Status | Result / evidence |
|---|---|---|---|---|
| R2-P01 | Play SMS permission/policy acceptance | Approved Play Console declaration/exception and actual Play Protect review. | BLOCKED | Internal testing does not waive policy. |
| R2-P02 | Push notification delivery | Authorized staging Firebase config and private EAS FCM V1 credential; verify generic lock-screen payload and token revocation. | BLOCKED | Credentials are not present in the checked-in staging profile. |
| R2-P03 | Mono linking/unlinking | Authorized Mono sandbox test flow, consent/revocation and backend reconciliation; never use production bank credentials. | PENDING | |
| R2-P04 | Dojah synthetic identity session | Authorized synthetic staging identity fixture and provider-approved test session. | BLOCKED | No KYC request in this round. |
| R2-P05 | EAS signing and final merged manifest | Confirm remote signing credential/project configuration without exposing or replacing keys; inspect actual APK package, permissions, receiver, backup rules and runtime behavior. | BLOCKED | Cached EAS CLI 27.11.0 and JDK 21 are present; Android SDK/ADB/Gradle and local keystore are absent. Staging inherits the uninspected remote `preview` environment, so provider/production-secret separation and remote signing cannot be certified. No EAS source upload or APK build was performed. |

## Latest automated source verification

- Full Node regression suite: **340 passed, 0 failed** (`node --test`, with the
  local test environment loaded). The receipt-parser TypeScript data fixture was
  renamed so Node no longer misidentifies it as a standalone test; its CommonJS
  test wrapper continues to execute the fixture assertions.
- Account-deletion cleanup coverage: **9 focused mocked tests passed** for
  confirmation gating, owner-isolated cleanup, in-flight write draining,
  failure fencing, PIN/biometric removal, email-scoped pending signup cleanup
  and durable tombstone behavior. No real deletion was attempted.
- Carousel regression: **8 motion tests passed**, including selected-card
  alignment, circular sentinel recentering, reduced-motion selection, removed
  accounts and interrupted-drag cleanup. The implementation fix restores the
  existing circular behavior; it does not redesign the animation.
- TypeScript validation, `npx expo install --check`, and Expo Doctor passed;
  Doctor reported **20/20** checks. `git diff --check` passed (Git emitted
  existing LF/CRLF normalization warnings).
- Android and iOS JavaScript bundle exports both completed successfully after
  the account-deletion changes, with staging API and public sandbox identifiers
  explicitly set; those values are present in both bundles.
- Resolved Expo config reports SDK 58 and package `com.ballerdict.TallySpends`.
  Staging profile specifies the staging API, internal APK distribution and
  public Mono/Dojah test   identifiers. CAMERA and RECEIVE_SMS are declared;
  RECORD_AUDIO is blocked. Expo native dependencies contribute legacy
  READ/WRITE_EXTERNAL_STORAGE permissions capped at Android API 32. SecureStore
  is configured, backup is disabled, and the SMS receiver is configured
  non-exported. Remote EAS environment values, signing and final merged APK
  manifest are unverified. `.easignore` excludes local environment and signing
  files. Source checks are not a substitute for APK inspection.
- No APK was built, so versionCode/build ID, install URL, SHA-256, signing
  fingerprint, merged permissions and receiver behavior are unavailable. All
  physical-device rows remain `PENDING` unless explicitly marked `BLOCKED`;
  source-level success is not device acceptance.

