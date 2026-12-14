# Product introduction

Both the product introduction and post-signup setup
now use the fixed light Aurora Violet brand in brand.ts, independent of selected
themes or Light/Dark/System preferences. This does not change saved app settings.
Background atmosphere, logo gradients and motion also use this fixed identity.
Birthday, employment, goals, PIN and completion share the introduction's visual language;
form content scrolls while Continue/Get Started remains outside entrance effects.
The onboarding folder has a nested layout under the root's authenticated-session guard.
Failed preference writes remain actionable and cannot advance setup.
Login and registration authenticate with the backend on their respective screens before
account setup is available. New registrations keep their backend session while
verifying email and completing setup, but onboarding routes require confirmed
email status. Passwords are never saved in onboarding state. Onboarding progress
is stored locally under the account scope; each preference write and completion
confirms the active backend session.
The current API contract has no onboarding-status or preference-persistence
endpoint. The six-digit PIN is stored in SecureStore for that account.

Verify a fresh install sees introduction before auth, skip/complete stays saved,
then signup proceeds email verification > birthday > employment > goals > six-digit PIN >
completion > dashboard > first-time tutorial. Test with
large text and a small phone. The intro uses the same colors for every theme. Reduced motion disables ambient motion.
Run brand.test.cjs, intro.test.cjs and completion.test.cjs for the brand boundary,
first-visit/persistence behavior and completion/retry checks.

The four-screen product introduction is separate from account setup. Its exact
headlines and descriptions come from the supplied brief, and the website's live
HTML confirms the positioning “Understand Your Money. Own Your Future.” and
theme color #20142A. No reference video was attached with this brief.

`app/intro.tsx` mounts `components/onboarding/OnboardingScreen.tsx`. That component
contains the reusable page, copy reveal, progress indicator, and navigation.
`AnimatedBackground.tsx` keeps one atmosphere behind the entire gesture-driven
pager. `OnboardingVisual.tsx` implements the existing logo reveal, drawing chart,
organizing budget cards/ring, and Smart Coach orb. `motion.ts` derives the active
brand palette from the central theme tokens and provides a cancellable ambient
animation hook. No runtime dependency was added. The original splash-mark-dark.png
is an alpha mask for the active theme gradient, preserving its exact geometry;
the wordmark uses the same system typography as the existing app.

The horizontal scroll position is a Reanimated shared value on the UI thread.
It drives background color, parallax, fading, and progress-bar widths. Worklets
schedule only page-index changes on the React Native thread. The logo precedes
the wordmark and copy. SVG dash offsets reveal the chart and progress ring;
budget rows use damped springs. Ambient loops run only while the screen is
focused and foregrounded and their visual is selected. Reduced motion cancels
loops, skips parallax/reveals and uses nonanimated button navigation. Swiping
and visible progress buttons remain available. No financial/account API is called
and no account balances, real transactions, or personalized advice are fabricated.

Root routing waits for the intro preference for signed-out visitors.
The login/signup and account-setup routes are unavailable until that preference
is completed or skipped, so a fresh visitor cannot bypass the introduction by
opening an auth route directly.
Authenticated users keep the existing PIN/security routing and skip the automatic introduction.
More > Replay onboarding opens the protected /intro-preview route. The replay uses the same splash, introduction, account forms and setup views with temporary local choices. It skips verification, disables credential and PIN entry, and returns to More without changing account state.
AsyncStorage key `ts_product_intro_v1` is set to `1` after Get Started, Skip, or
the sign-in action. Existing `ts_onboarding_completed=true` also bypasses the
introduction, without changing or deleting that account-setup flag. Storage
failures are actionable and never claim completion. The current intro route stays
mounted while saving/navigating so persistence cannot unmount the CTA before its
authentication destination is selected. A completed direct intro link redirects
to login; Android Back cannot return to it after leaving.

Get Started replaces the route with `/signup`. Skip and “I already have
an account” use `/login`. `components/AuthScreen.tsx` validates and submits login or
registration immediately, handles backend errors on that page, and establishes
the returned session before routing. New users verify email before optional full date of birth, employment,
goals, secure six-digit PIN setup and “You're all set.” Returning users with
explicitly saved incomplete setup unlock first and resume its saved stage;
completed users go to the dashboard. A signup restarted before PIN creation
resumes its saved stage without opening protected app screens; existing PINs
still require the normal app unlock. Root route guards require a valid backend
session and confirmed email for onboarding. Android Back moves to the
previous introduction page; at the first page it uses normal OS back behavior.
An incomplete visit is not marked as skipped just because the app closes.

Safe-area-aware controls have at least 44-point targets. Main text follows system
font size and pages can scroll vertically at large text sizes or short heights.
Decorative preview labels keep their proportions and are exposed as a single
descriptive illustration to screen readers; offscreen pages are hidden from the
accessibility tree. Real navigation is separate from decorative mock cards.

Run `node src/onboarding/intro.test.cjs` for persistence, legacy-account bypass,
failed read/write handling, and auth-route contract checks. Run the startup and replay tests to check the logo transitions and preview isolation.

Physical-device acceptance remains required: fresh app data opens the story;
existing signed-in/completed users bypass it; swipe/Next/progress/Skip/Back all
work; both CTAs open the right authentication screen; completion survives restart; safe
areas, large fonts, screen readers, reduce motion, landscape/tablet resizing,
background/resume and touch feel remain correct. Measure frame rate on supported
Android/iOS hardware; a bundle export does not establish 60 FPS. Use fresh test
app data rather than deleting a real user's preferences or secure PIN.

## Authentication and birthday design

Login and sign-up have separate `/login` and `/signup` routes, linked below each
form. `/auth` remains a compatibility redirect. Both use the fixed onboarding
palette and retain registration validation, email verification and password recovery.

The splash shows only the wallet mark. The introduction reveals its wordmark
and copy after the wallet lands. Both account forms show the mark above a white
card, with falling coins, naira signs and charts behind it. The symbols stay
still with reduced motion and stop animating when the screen loses focus.

The intro and PIN screen share a 620 ms logo transition with cubic easing.
Plain login uses a fade. Reduced motion skips the travel and decorative reveals.

New registrations start at `birthday`, then `job`, `goals`, `pin`, and `complete`.
Existing saved setup stages are preserved. The birthday picker collects day,
month, and year as `YYYY-MM-DD`, clamps month lengths and leap years, disallows
future dates, and requires an explicit selection before saving. Skipping does
not store the initial wheel date. The birth date is account-scoped device data in
personalization. The profile shows it with a device label only when there is no server date.
The profile update contract does not accept date-of-birth changes.
