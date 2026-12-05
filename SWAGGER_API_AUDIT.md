# TallySpends staging Swagger API audit

## 1 December 2026 live recheck

The staging Swagger was re-downloaded and decoded. The live specification contains
70 operations across 63 paths. Confirmed contracts used or extended by this
frontend stabilization include:

- `POST /api/users/me/avatar`: multipart `file`, JPEG/PNG/WEBP, 5 MB, machine-readable avatar errors.
- `PATCH /api/users/me`: `avatarUrl`, empty-string removal and 3-letter `defaultCurrency`; backend is authoritative for `invalid_avatar_url` and `invalid_currency`.
- `POST /api/receipts/ocr`: multipart `file`, JPEG/PNG, 1 MB, 4000 × 4000; `text`, `lines` and `processingMs` success metadata; confirmed machine-readable errors and HTTP status codes.
- `POST /api/wallet/kyc`: `details_rejected` duplicate-BVN message must be preserved exactly.

The previous 69-operation/60-path figures are superseded by this live recheck.
The Swagger remains source evidence only; authenticated avatar/OCR/KYC success
responses, native file conversion and physical-device behavior remain to be
verified with authorized staging fixtures.

### Account deletion contract clarification

The current operation requires a JSON `DeleteAccountRequest`; its schema has a
nullable string `password`. Protected Bearer auth is required. Swagger documents
200, 401 and 429 only and provides no response body schema. It does not confirm
financial preflight, wallet/bank/provider closure, outstanding balance handling,
record retention, or cascade deletion. The frontend is reachable from Settings
and sends the password after local confirmation; it signs out only after HTTP
200. Per-user local profile/planning/Coach/notification/personalization caches
and the SecureStore PIN are not comprehensively removed, so this is not complete
device-side erasure. No deletion request was executed.

Retrieval date: 29 November 2026.

Authoritative document:

- `https://tallyspendapi-staging.up.railway.app/swagger/v1/swagger.json`
- Retrieval succeeded; no production endpoint or environment was used.

## Summary

The latest staging Swagger documents **69 operations**: 69 HTTP operation/method pairs across 60 paths.

- 58 operations have a matching route literal or parameterized route in frontend TypeScript/JavaScript source.
- 11 operations do not have a direct source-route reference.
- The Swagger confirms Bearer authentication for protected operations and includes `/api/users/me/delete` and `DELETE /api/bank-accounts/{id}`.
- Live staging GET verification was read-only. The existing integration runner reported 33 passes and 2 failures; both failures are the account-2 budget-status HTTP 500 and the resulting budget decoder state.
- Additional account-1 read-only probes returned 200 for `/api/accounts/me`, `/api/bank-accounts`, `/api/transactions`, transaction summaries/category, analytics, chat history, savings and Ajo. `/api/wallet/resolve-account` was returned 404 for the intentionally invalid synthetic account probe.

This is Swagger/source evidence, not deployed financial-account isolation or physical-device verification.

## Direct counts

| Measure | Count |
|---|---:|
| Documented HTTP operations | 69 |
| Documented paths | 60 |
| Operations referenced by frontend source | 58 |
| Operations with no direct frontend source-route reference | 11 |
| Live read-only staging checks | 33 passed, 2 failed |

The 58 count measures route-reference coverage, not end-to-end correctness. Each endpoint remains classified by implementation and verification evidence.

## 11 operations not directly referenced

- `GET /api/transactions/by-category`
- `GET /api/transactions/summary`
- `GET /api/wallet/virtual-account`
- `PATCH /api/users/me/tallytag`
- `POST /api/auth/forgot-password/verify`
- `POST /api/sms/parse`
- `POST /api/wallet/dev/fund`
- `POST /api/webhooks/anchor`
- `POST /api/webhooks/dojah`
- `POST /api/webhooks/mono`
- `PUT /api/ajo/groups/{id}/contributions/{contributionId}/mark-missed`

Webhook routes belong to server/provider integration and are not client UI routes. `/api/wallet/dev/fund` must remain disabled outside the sandbox environment.

## Endpoint integration matrix

| Feature | Endpoint | Swagger | Frontend status | Verification | Required action |
|---|---|---|---|---|---|
| Account deletion | `POST /api/users/me/delete` | Available | Implemented in source; password confirmation and logout cleanup added | Awaiting authorized disposable-account verification | Confirm 200 semantics, 400/422/409 behavior, financial preflight and provider closure. Do not test existing accounts. |
| Bank unlink | `DELETE /api/bank-accounts/{id}` | Available | Integrated | Source/unit coverage; no live mutation | Authorized synthetic unlink test and provider revocation/refresh verification. |
| Linked bank list/link | `GET /api/bank-accounts`, `POST /api/bank-accounts/link` | Available | Integrated | Live list read: 200 account array; link physical/provider verification pending | Confirm stable masked account/external ID and duplicate-link behavior. |
| Financial identity | `GET /api/accounts/me` | Available | Read through account services in source | Live read shape: 200, keys `id,name,type,currency,balance` | Clarify whether this represents a user wallet account or a selectable financial account and bind IDs safely. |
| Transactions | `GET/POST/PATCH/DELETE /api/transactions` and `/api/transactions/{id}` | Available | Partially integrated; manual create/edit/delete, filters and read feed exist | Live GET array, cross-account read denial probe | Confirm account ownership, complete feed/pagination and account filter. No state-changing mutation was tested. |
| Transaction summary/category | `GET /api/transactions/summary`, `/by-category` | Available | Documented but unused in current primary UI | Summary live 200; category live 200 | Integrate only if the aggregate semantics and account scope are usable and timezone/date behavior is confirmed. |
| Analytics | `GET /api/analytics`, `POST /api/analytics/refresh` | Available | Integrated | Live monthly analytics 200 | No documented `accountId`; confirm whether this is consolidated user or selected-account data. |
| Spending Rhythm | Heat map is in analytics response | Available only as analytics fields | Local helper plus backend heat map | Unit coverage; live timezone contract unconfirmed | Confirm IANA/UTC aggregation and DST behavior. |
| Coach | `POST /api/chat`, `GET /api/chat/history` | Available | Text chat integrated; on-device histories separated | Live history 200, 2 rows on account 1 | Swagger has only `{message}` and no account/conversation scope; server isolation remains backend blocked. |
| Budgets | create/current/status/category | Available | Partially integrated | Account 1 status 404 and account 2 status 500; read-only live evidence | Fix account-2 500 and document no-budget 404, category allocation and mutation semantics. |
| Savings goals | GET/POST/PUT/DELETE | Available | Partially integrated | Live GET 200 with account 1 | Confirm withdrawal/contribution and lifecycle semantics where not already represented. |
| Ajo | create/join/status/my/mark-paid/missed | Available | Partially integrated | Live `my` 200 | Confirm obligations, membership, contribution and miss/payment semantics. |
| SMS | `POST /api/sms/parse`, `/api/sms/import` | Available | Parse not directly used; import with optional accountId integrated | Source unit coverage; physical delivery pending | Confirm duplicate keys/import acknowledgement and source/deduplication rules. |
| OCR | `POST /api/receipts/ocr` | Available | Backend-only implementation exists | Not live; synthetic physical receipt pending | Confirm multipart/body contract and deployed response schema. |
| Wallet | balance, ledger, account, transfer, send, resolve and idempotency | Available | Integrated and tested in source | Live balance/ledger/account/KYC reads passed | Physical sandbox fund/transfer testing requires separate approval. |
| Recipients | wallet resolve-account and external transfer routes | Available | Wallet resolution and transfer foundations exist | 404 for intentionally invalid synthetic account | Confirm verified name, bank code and transfer status semantics. |
| KYC | wallet KYC routes | Available | Integrated | Live status read passed | Fresh synthetic submission/provider acceptance remains provider/backend gated. |
| Notifications | register-token | Available | Integrated | Source/unit coverage | FCM credentials and server token lifecycle remain provider/backend gated. |
| Payment IDs | send lookup and tagged lookup | Available | Some UI/payment integration exists | Unverified | Complete external recipient/payment-ID matrix before UI expansion. |
| Password/email/registration/auth | auth and verification routes | Available | Integrated | Live login/refresh/profile passed | Provider and physical verification remain. |
| User profile | GET/PATCH `/api/users/me`, avatar, tally tag | Available | Integrated except tally-tag route not directly referenced | Live profile passed | Confirm avatar/tally-tag schemas and UI behavior. |
| Webhooks | Anchor, Dojah, Mono | Available | Server/provider side | Not client integration | Provider responsibility; no frontend test credentials or secrets. |

## Corrections to previous assessments

1. **Account deletion is not missing.** The Swagger documents `POST /api/users/me/delete` with a JSON `{ password: string|null }` request. It was not safely executable from the old support-review-only screen. Frontend integration now requests password confirmation and performs local logout/cleanup only after an HTTP 200, but no live destructive test is performed.

2. **Bank unlink is not missing.** The Swagger documents `DELETE /api/bank-accounts/{id}` and frontend source already implements the route. Its live mutation remains approval-gated.

3. **Manual transaction PATCH/DELETE were not absent.** Both routes exist. Source guards, readback and unknown-outcome handling are present; live ownership authorization is not yet verified.

4. **Savings and Ajo endpoints exist.** They are partially integrated rather than entirely absent. Live account-1/2 savings and Ajo reads passed, so “missing” is no longer an accurate description.

5. **SMS parse/import endpoints exist.** Import is integrated. Server duplicate/import acknowledgement remains to be verified; the current frontend must not claim SMS/Manual/Mono deduplication beyond the declared contract.

6. **The transaction and analytics APIs still do not expose a linked-account filter.** `/api/transactions` has date/category/vendor/amount/payment/type filters but no `accountId`, and `/api/analytics` has period/anchor/currency only. Selecting a linked card therefore still does not account-scope those screens.

7. **Coach server history is not account-scoped in Swagger.** `/api/chat` accepts only `message`, and `/api/chat/history` has no account/conversation scope in the published request/response evidence. Bearer auth alone is not financial-account isolation.

8. **The account-2 budget 500 is genuine backend-failing behavior, not just frontend decoder failure.** Account 1 404 is a valid no-current-budget response according to the runner; account 2 500 needs server diagnosis.

## Genuine remaining backend requirements

- Fix account-2 `GET /api/budgets/current/status` and provide sanitized server diagnostics.
- Publish linked-bank/Wallet/account-specific transaction, analytics and heatmap filters or explicitly document consolidated semantics.
- Publish stable external financial-account IDs and account ownership guarantees.
- Publish account-scoped Coach conversation IDs, list/get/delete semantics and authoritative structured financial context.
- Publish full account-deletion success/preflight/closure/retention semantics and provider closure behavior.
- Confirm budget overall update/delete and category allocation/recalculation, Ajo lifecycle obligations and savings withdrawal semantics.
- Confirm transaction pagination/provenance/deduplication and SMS duplicate acknowledgement.
- Confirm analytics timezone/DST and missing-savings semantics.

## Frontend implemented from confirmed Swagger

- Account-deletion service and destructive confirmation UI.
- Existing bank unlink route remains preserved and its unit contract is covered.
- Existing manual transaction create/PATCH/DELETE and live readback foundations remain unchanged.

No mocked success state, account filter or backend contract was invented. No state-changing staging or account-deletion request was sent.

## Provider and regulatory dependencies

- Physical SMS permission/receiver/manifest and Google Play treatment.
- EAS Firebase/FCM credentials and token lifecycle.
- Mono provider consent/revocation and linked-account synchronization.
- KYC/Dojah and BVN constraints.
- Account closure, provider closure, NDPC/retention and support/identity verification.

## Validation status

- TypeScript: passed.
- Account-deletion, unlink and transaction focused tests: 20 passed, 0 failed.
- Complete Node regression suite: 307 passed, 0 failed with the staging API origin explicitly configured.
- Expo package check: dependencies up to date.
- Expo Doctor: 20/20.
- Read-only staging: 33 passes, 2 dependent failures in the existing runner.
- No APK build, deployment, push, production access, money movement or destructive test.

## Final regression follow-up

The latest complete local Node suite passes **331/331** after restoring the
dashboard carousel's tested circular sentinel behavior. TypeScript validation,
Expo dependency compatibility, Expo Doctor (**20/20**), and Android/iOS
JavaScript bundle exports also pass. Resolved Expo source configuration remains
staging-only for the staging EAS profile; no APK, account deletion, production
request, KYC submission, or money movement was performed. These results do not
change the API-contract blockers recorded above or establish physical-device
acceptance.
