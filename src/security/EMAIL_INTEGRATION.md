# Automated email frontend integration

Updated 20 November 2026. The app calls the existing TallySpends backend; Resend
credentials, sender configuration, delivery and DNS remain backend responsibilities.
No Resend SDK, API key, provider call or DNS change was added to the Expo app.

## Existing authentication and supported integration

| Flow | Existing route and request | Frontend status |
| --- | --- | --- |
| Login | POST `/api/auth/login` with `emailOrTallyTag`, `password` | Preserved. Requires a real backend access token; offline/mock sign-in is not accepted. Authentication debug logs were removed. |
| Signup | POST `/api/auth/register` with `fullName`, `email`, `password`, `tallyTag`, `phoneNumber`; login if registration does not return tokens | Preserved. Onboarding stages credentials in SecureStore and finishes only after a backend session. The legacy account migration helper also requires server registration/login, not local authentication success. |
| Request/reset code | POST `/api/auth/forgot-password` with `email` | Connected from sign-in, PIN recovery and Password Settings. Email is normalized. The same endpoint handles resend. Responses use a neutral account-safe acknowledgement, never backend response text. |
| Confirm code and new password | POST `/api/auth/reset-password` with `email`, `code`, `newPassword` | Connected. The existing contract uses a six-digit code. New-password confirmation is checked locally. The backend validates the code and changes the password in the same request; no separate verify-code route is assumed. |
| Authenticated password change | POST `/api/auth/change-password` with `currentPassword`, `newPassword` | Existing working flow preserved, including session refresh and sign-out after completion. |
| Push registration | POST `/api/notifications/register-token` with `expoPushToken` | Existing working integration preserved. Push registration and local notification settings do not control email delivery. |

The existing password-recovery routes/payloads come from the repository's current
integration, introduced in commit `b32b6ad`. The live Swagger specification could
not be retrieved during this audit (DNS lookup failed). The verification contract below was subsequently supplied by the backend developer. No unconfirmed preference routes or provider configuration were added. No authenticated delivery or live password reset was performed.

## Recovery behavior and security

- A synchronous request guard blocks duplicate taps before any storage/network
  await. There are no automatic email-request or reset retries.
- Requesting a code reserves a 60-second device-wide cooldown before dispatch.
  Only retry timestamps are persisted, so closing/reopening the form or restarting
  the app does not accidentally send another email. Changing the address does not
  bypass this guard. The backend remains responsible for authoritative rate limits.
- HTTP 429 honors `Retry-After` as seconds or an HTTP date, with a minimum
  60-second wait. Reset-attempt and email-request cooldowns are kept separately.
- A timed-out request may already have reached the backend. Its cooldown is kept;
  the user is told to check their email, or try signing in with the new password.
  The UI does not falsely report failure as proof that no change occurred.
- Code entry supports OTP autofill. Users can choose “I already have a code” or
  correct their email without requesting another message.
- Requests have a 20-second UI timeout and are aborted when leaving the form.
  Entered codes/passwords are cleared on backgrounding, cancellation and success.
  They are never placed in navigation parameters, logs or persisted recovery data.
- HTTP 400/410 produces an actionable incorrect/expired-code or rejected-password
  error without echoing server details. HTTP 200/204 can confirm reset completion;
  pending responses do not show “Password updated.” A 202 code-request response is
  treated as a request acknowledgement, not proof of inbox delivery.
- Password Settings now opens the same recovery form instead of claiming automated
  recovery is unavailable. Completion there ends the local authenticated session.
  Login and PIN recovery keep their existing post-reset navigation.

## Email verification (contract supplied 20 November 2026)

All three calls use the existing Bearer session and shared refresh coordinator:
- GET /api/auth/verify-email/status requires { email, emailVerified }.
- POST /api/auth/verify-email with { code }: only HTTP 200 with emailVerified: true confirms completion. HTTP 400 displays the supplied message.
- POST /api/auth/verify-email/send: HTTP 429 displays the supplied message and starts a fresh one-minute cooldown.

Signup automatically sends the first code on the backend. After registration at
the end of onboarding, an account-scoped pending marker opens the code screen
after the existing PIN/biometric lock. No extra email request runs automatically.
Users may defer verification and keep using the app. The dashboard banner appears
when the backend reports false. Failed status checks offer retry and never invent
a verified state. Status refreshes on unlocked app entry and foreground return,
including after sign-in following a password reset.

Codes contain six digits and expire after 30 minutes according to the backend.
Codes are never persisted or logged; entry clears on backgrounding. Resends reserve
a persistent device-wide 60-second cooldown before dispatch and retain it on
uncertain outcomes. Duplicate taps are guarded. Account changes and app lock abort
requests. Stale status responses cannot overwrite successful verification.
Wallet access is unchanged; future verification enforcement must be server-side.

## Remaining backend contracts

Email preference endpoints/categories and unsubscribe behavior remain unspecified.
Push settings are not email preferences. No verification-link contract was supplied;
this integration uses codes only. Resend delivery, DNS and security-alert generation
remain backend responsibilities. Tests use mocked responses; live delivery and
Android/iOS signup, unlock, autofill and email-app round trips still require testing.

## Before production

The backend owner should confirm neutral forgot-password responses for registered
and unregistered addresses (including timing), server-side request/attempt limits,
single-use expiring codes, reset success/error status semantics, session revocation
after a password reset, and the authoritative password policy. Existing recovery
accepts a minimum of six characters; the current-password settings flow requires
eight. This audit preserves both existing rules pending one confirmed server policy.

The backend owner also completes Resend sender/domain verification and delivery
handling. Once configured, test actual delivery with a controlled registered
account, unknown-address neutrality, incorrect/expired/used codes, resends,
rate limiting, offline/timeout behavior and sign-in after resetting. Verify iOS
and Android autofill, keyboard scrolling, backgrounding into an email app, and
screen-reader navigation. Run any link-verification and preference persistence
acceptance tests only after their contracts are supplied.

## Validation

Run `npm run typecheck` and the recovery, security, registration, onboarding and
push-notification tests. `passwordRecovery.test.cjs` covers wire payloads, neutral
messages, duplicate requests, persisted cooldowns, server retry deadlines, invalid
and expired codes, cancellation, uncertain results and timestamp-only persistence.
These are mocked HTTP/storage tests; they do not prove Resend delivery.
