# Second-round Android regression checklist

Use only staging synthetic accounts. Record APK build ID, source revision, version code, signing certificate fingerprint, device/Android version and environment. Do not place tokens/passwords/BVN/NIN in screenshots or reports. All items below remain device acceptance work unless explicitly evidenced in the issue register.

## Before requesting the APK
- [ ] Backend fixes account-2 budget-status HTTP 500; verify a populated budget response.
- [ ] Confirm manual mutation/source/ownership and planning allocation contracts.
- [ ] Configure environment-specific Firebase client config and private EAS FCM V1 credentials if push is in scope.
- [ ] Run TypeScript, full suite, targeted lint, Expo Doctor and Android export; inspect staging isolation, archive exclusions and secret scan.
- [ ] Obtain explicit EAS-build approval; preserve staging Mono/Dojah public configuration.
- [ ] Inspect actual merged manifest: only required permissions, RECEIVE_SMS (no inbox READ_SMS), BROADCAST_SMS guard, exported receiver behavior, backups disabled. Verify native SMS bridge apiVersion 2.

## SMS
- [ ] Settings entry visible; updated build required message on incompatible native client.
- [ ] No permission prompt or collection before explicit consent; deny/revoke/grant status updates on resume.
- [ ] Enable with exact approved sender; supported debit/credit alerts import correct amount, direction, bank and narration.
- [ ] OTP/password/unrelated/wrong-sender alerts never stored or uploaded; existing inbox untouched.
- [ ] Multipart alerts, duplicate delivery, missing network, server 429/500, full/corrupt queue, seven-day processing expiry.
- [ ] Concurrent automatic/manual sync issues one import; failed refresh retains encrypted messages for retry.
- [ ] Withdraw during import: cancel subsequent requests; no later batch; native collection disabled; queue cleared; failures shown honestly.
- [ ] Logout/session expiry/account A-to-B switch cannot upload A's records under B. Relaunch and permission revocation covered.
- [ ] Last success/counts are accurate; already-uploaded messages are not described as deleted by local withdrawal.

## Planning and transactions
- [ ] Budget-service failure leaves savings/Ajo usable, and vice versa; unavailable balance is never zero.
- [ ] Create monthly budget/category; record income and expense; edit category; compare remaining totals across screens/restart.
- [ ] Partial category failure reconciles created budget before retry; timeout/repeated tap does not duplicate planning actions.
- [ ] Manual edit/delete: explicit confirmation, readback, amount/date/category/payment method/recurrence preserved; offline/unknown outcome handled.
- [ ] Backend rejects another account's mutation; imported SMS/Mono and wallet ledger cannot be mutated through manual controls.
- [ ] Search/date filters/history completeness, month/time-zone boundaries, large transaction sets and cross-source deduplication reconcile.
- [ ] Overall budget deletion remains blocked until a real contract exists; no zero-allocation workaround.
- [ ] Savings/Ajo tracker creation, membership and contributions persist; no claims of unperformed wallet movement or unsupported withdrawals.

## Dashboard, Mono and onboarding
- [ ] Two or more actual cards wrap both directions; one-card case works; no fabricated account cards.
- [ ] Slow drag, fast fling, arrows, indicators, reduced motion, large fonts and rotation preserve selection/preview/haptics.
- [ ] Link/unlink/reorder/refresh during carousel use retains the right account; unavailable bank balance remains unavailable.
- [ ] Mono 2.4.0 widget has no outdated SDK warning; linking/cancellation/persistence/unlinking and service outage regressions pass.
- [ ] Fresh synthetic signup prompts verification according to approved backend policy; backend performs staging verification where needed.
- [ ] Tour offered after targets load; interrupt before Start and resume; explicit Skip/Complete stay saved; Settings replay works; accounts isolated.

## Coach, OCR and notifications
- [ ] Coach answers known budget/spending facts exactly; unavailable service returns explicit missing information, not invented numbers.
- [ ] Wallet balance distinguished from recorded cash flow; history and financial context isolated across accounts.
- [ ] Synthetic receipt camera/gallery, rotation, size boundary, JPEG upload, extraction, corrections and single transaction submission.
- [ ] OCR timeout/cancel/401 refresh/429 cooldown/unreadable receipt; no private provider key in source/export/build archive.
- [ ] Push grant/deny, registration/rotation, foreground/background/closed-app delivery and taps after unlock.
- [ ] Payload URLs and unknown routes cannot navigate; old-owner notifications do not reveal details; local notifications clear on exit.
- [ ] Backend token revocation and generic lock-screen payloads verified, including existing Android channels/user overrides.

## Separately controlled acceptance
- [ ] Obtain approval before external sandbox bank transfers or any additional money movement. Cover authorization, idempotency, unknown outcomes, limits, failed/pending reconciliation and account isolation.
- [ ] Coordinate new synthetic KYC with backend before submission; verify Dojah review, details, errors and dedicated account. No production BVN bypass.
- [ ] Finalize backend/provider/legal closure contract, web request page and retention disclosure before enabling automated deletion.
- [ ] Obtain explicit destructive-test approval for a dedicated disposable synthetic account. Do not delete shared staging accounts. Cover funds/obligations/pending states, provider closure, token revocation, local cleanup and prohibited recovery.

## Preserve previously passed flows
- [ ] Login/logout/session persistence; PIN/biometrics; SecureStore/token migration and refresh; profile/themes; account switching.
- [ ] Manual create; bank linking/unlinking; dedicated wallet display/copy/share; previously approved P2P behavior.
- [ ] Keyboard, back buttons, navigation, network recovery and app stability; prior Android layout improvements.

Do not mark VAPT or public launch ready until critical backend, native, distribution and closure gates are resolved. Automated test counts include legacy isolated fixture suites and do not prove those financial features exist on the server.
