# Onboarding refinement and guided tour

## Existing experience preserved

The four-slide Aurora introduction, shared setup frame, goals and employment
questions, secure PIN flow, account registration, email verification, and existing
sectional Smart Coach tutorials are reused. No financial data is fabricated.
No authentication contract, production environment, OCR integration or credentials
are changed by this work.

## Sequence

Introduction -> signup -> email verification -> optional full date of birth -> optional employment -> optional
goals -> required PIN -> completion -> dashboard -> Home tour offer. New signup
sessions retain a valid backend session while email is verified and setup
continues; onboarding routes remain blocked until the backend confirms email.
Restarting before PIN creation resumes that signup flow. Returning accounts with
a PIN continue through the normal app lock.
The initial tour offer also waits for the real Home overview to be measurable.

The optional six-stage tour introduces the Home overview, transaction entry,
budgets/savings, Ajo, analytics and Smart Coach. Targets are existing controls;
the tour never submits a transaction, opens a sensitive form, or requests bank
access. Next/Back navigate between Home and Budget. Missing targets are skipped.
The user can decline, skip, resume an interrupted tour, or replay from Settings.

More > Replay onboarding previews the splash, introduction, account forms and setup using disposable choices. Settings > Your goals reuses the existing question screens to explicitly
edit preferences. Settings > Tutorials includes the whole-app tour and existing
sectional guides. Goal choices provide a real next-step link on Home.

## Persistence and boundaries

Non-secret preferences use AsyncStorage key `ts_personalization_v1_<encoded owner>`.
Pending signup uses a normalized email draft owner; registration copies the draft
to the authenticated profile scope. Writes are serialized per owner and published
only after successful persistence. Failed saves do not advance the screen.
Old device-wide goal/employment keys have no reliable owner metadata: they remain
untouched and are not assigned to an arbitrary account. Users can reselect goals
in Settings. This is an intentional account-isolation limitation.

Tour status uses `ts_app_tour_v1_<encoded owner>` with status and step. Signup
enrolls new accounts; returning accounts without this record are not automatically
enrolled. Completion/dismissal persists. An interrupted active tour can resume;
an offer dismissed by closing the app does not repeatedly interrupt the user.
Logout cancels pending tour starts. Old sectional records remain intact.

These preferences and tour records are local to this installation. Backend
endpoints for cross-device personalization/tour sync are not confirmed and were
not invented. Neither profile KYC completeness nor legal-consent acceptance is
inferred: those require a confirmed backend/product contract. Profile attention
now reflects a confirmed unverified email, rather than an unconditional badge.

Background push registration syncs existing permission only. Notifications has
an explicit enable action; camera, gallery and SMS retain their contextual flows.

## Files in this refinement

- New: `src/onboarding/personalization.ts`, `personalization.test.cjs`,
  `app/personalization.tsx`, `src/coach/spotlight.ts`, `tutorials.test.cjs`.
- Tour: `src/coach/tutorials.ts`, `components/SmartCoachTutorialLayer.tsx`,
  `components/RadialFloatingBot.tsx`, `app/(tabs)/_layout.tsx`.
- Setup: `src/store.ts`, `app/auth.tsx`, `app/onboarding/{birthday,job,goals,pin,complete}.tsx`,
  `components/onboarding/SetupFrame.tsx`, `components/OnboardingReveal.tsx`.
- Integration: `app/_layout.tsx`, `app/(tabs)/index.tsx`, `app/profile.tsx`,
  `app/settings.tsx`, `app/settings-about.tsx`, `app/notifications.tsx`,
  `src/services/pushNotificationService.ts`.

Other dirty files in this checkout belong to earlier work; they were preserved.

## Automated validation

- TypeScript: `npm run typecheck` passed.
- Full Node suite: 266 passed, zero failed.
- New personalization/tour suite: 17 passed, including a repeat after final edits.
- ESLint: the 11 core onboarding/tour implementation files pass without warnings.
  The broader 22-file integration check still reports shared-file lint errors
  (hook rules in Home, root layout, store and floating coach; JSX escaping in
  floating coach; notification enum namespace resolution) and unused-import/
  dependency warnings. This is not a repository-wide clean lint result.

## Real-device acceptance checklist

Use synthetic staging accounts; do not clear a real user's app data.

1. Fresh installation: introduction, signup, email verification, skip optional
   answers, valid PIN, completion, dashboard and first-time tutorial work. No
   unsolicited OS permissions appear.
2. Close/reopen at each setup stage; continue the saved draft. Test offline and
   failed storage writes: actionable errors, no false completion or lost answers.
3. New account: Home settles before the offer. Accept, decline, Back, Next, Skip
   and Finish work; six targets refer to actual UI even with no financial records.
4. Background/foreground, Android Back, navigation away, orientation and scrolling:
   no stuck overlay or stale spotlight; interrupted progress can resume.
5. Returning account: no repeated offer. Replay the guided tour from
   Settings; confirm saved PIN, answers and account data remain unchanged.
6. Switch accounts during delayed loads/saves and tour start: no other account's
   answers, completion status or tooltip is displayed. Edit goals and restart.
7. Small phones, landscape, large fonts, TalkBack/VoiceOver and reduced motion:
   controls remain reachable, tooltip content scrolls, targets align, animations
   respect accessibility settings. Check light/dark themes and fixed Aurora intro.
8. Verify/unverify email on staging: badge reflects confirmed status. Decline and
   enable push permission from Notifications; confirm backend registration retry.

Automated tests do not establish native geometry, frame rate, OS permission
behavior, email delivery or staging end-to-end functionality. Those remain device
acceptance work. No APK has been distributed or code pushed by this task.
