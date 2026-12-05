# Home motion — 29 November 2026

The existing dashboard design and data sources are retained. Motion assembles its sections independently after successful authentication. There are no new runtime packages, backend changes, fabricated balances or data-fetch delays.

## Architecture and timing

The repository uses Expo SDK 58, React Native 0.88.1, Reanimated 4.7.1 and Worklets 0.13. The requested SDK 54 versioned documentation was consulted before implementation; no SDK downgrade was made. The native OS splash and the existing in-app launch composition remain separate; see [SPLASH_SCREEN.md](SPLASH_SCREEN.md).

`MotionPreferenceProvider` supplies the initial system reduced-motion preference and listens for changes. `HomeMotionProvider` sits inside the existing security provider, around the existing guarded stack. Its clock starts only when the authenticated session is unlocked, the home route is visible and the startup overlay has finished. All requests and route guards run independently of this cosmetic clock.

The provider scopes its clock by authenticated owner without remounting the navigation stack. Account-card selection, data revision and screen focus do not create a new clock. Refreshing, switching tabs, relocking and returning from the background do not restart the full entrance. Leaving home or backgrounding during the entrance settles the composition. Signing out and starting a new authenticated session creates a new entrance.

| Section | Starts | Motion |
| --- | ---: | --- |
| Greeting | 0 ms | Opacity and 10-point vertical reveal |
| Profile | 25 ms | Opacity and scale from 0.94 |
| Notification/support controls | 55 ms | Opacity and scale from 0.94 |
| Bottom navigation | 80 ms | Opacity only; existing position and dimensions |
| Wallet/linked-bank carousel | 90 ms | 16-point upward reveal with monotone spring-like settling |
| Balance | 150 ms | Opacity only; current privacy setting always applies |
| Deposit / Withdraw / Transfer | 200 / 245 / 290 ms | Separate overlapping reveals |
| Smart Insights | 320 ms | Opacity and vertical reveal |
| Ajo / savings / budgets | 365 / 410 / 455 ms | Independent reveals in the existing layout order |
| Smart Coach button | 430 ms | Opacity and restrained scale |
| Recent activity | 480 ms | Opacity and vertical reveal |

Sections settle over 360 ms; the shared entrance clock ends at 860 ms. Late data appears at the clock's current pose rather than restarting the sequence. The home stack destination uses a 320 ms native fade instead of the horizontal authentication transition. Root financial, account and settings routes inherit `fade_from_bottom` with the shared 320 ms page token; native transition duration support differs between Android and iOS. Tabs use a 320 ms content fade, with a UI-thread spring for the selected navigation pill. Reduced motion disables page/tab animation. Lock and logout destinations cover protected screens immediately.

## Reusable primitives

- `src/motion/tokens.ts`: durations, easing, stagger, scale/distance limits, a clamped spring, section timing and bounded card-motion calculations.
- `HomeStageView` / `useHomeStage`: sections driven by the single home clock; wrappers keep existing layout styles.
- `MotionPressable`: 80 ms compression to 0.975 and a non-overshooting spring release. Press handlers run immediately. Existing refs, accessibility props and dynamic pressed styles are forwarded. Haptics are opt-in.
- `MotionReveal`: a short mounted-content reveal with an optional stagger delay, without postponing children, requests or interactions. PIN heading, indicators and keypad share this primitive.
- `MotionSwap`: immediate replacement of selected content with an incoming reveal. It never keeps an outgoing financial snapshot. Hidden content also leaves the accessibility tree and hit testing.
- `MotionDisclosure`: a 160 ms layout transition for explicit expansion/collapse actions, used for the Coach attachment tray.

Reduced motion resolves all of these to their final poses without spring/translation/scale animation. Changing the preference during the home entrance cancels the remaining motion. Direct finger-driven scrolling and dragging remain available. Existing theme transitions share the duration/preference: same-mode palette changes retain the existing 320 ms, 30 fps color interpolation; switching light/dark remains atomic to preserve text contrast. Theme colors still update on the JS thread; they are not represented as UI-thread animations.

## Accounts and interactions

The bank carousel retains native horizontal gestures, fast deceleration, interval snapping, its original card sizes and the existing circular account order. Reanimated receives scroll offsets on the UI thread. Adjacent cards scale down only to 0.965; decorative card artwork moves by at most 5 points. Balance text does not parallax. JS receives discrete drag/settle events rather than a callback every scroll frame.

The selected account commits only after settling. Smart Insights stays hidden during movement and reveals the newly selected account's existing content. Wallet insights still use the wallet ledger. Linked accounts without a confirmed transaction feed remain unavailable; no user-wide transactions are substituted. Plans remain user-level, and recent transactions retain their existing "Your account activity" label. Balance hiding immediately removes the displayed amount, including during animation.

Initial positioning and content-size updates now include the leading loop sentinel; previously the latter could position the carousel one account early. Selection is retained when records arrive, reorder or disappear. Pending drag callbacks are cleared on layout/account-list changes and unmount.

Dashboard cards and actions, filter controls and Coach controls share press feedback. Expense charts reveal the currently selected period/style without retaining the old chart. Smart Coach and its tool sheet use a short opacity/vertical entrance instead of the full native slide. The Coach action menu uses the common restrained spring, smaller hover emphasis and haptics only for a committed action or drag snap. Existing screen-reader actions and Android back handlers remain intact. Insight/planning autoplay pauses when its route loses focus, the app backgrounds or reduced motion is enabled.

## Files changed for this task

| Files | Change |
| --- | --- |
| `src/motion/Motion.tsx`, `src/motion/tokens.ts` | Shared motion preferences, clock, tokens and primitives |
| `app/_layout.tsx` | Presentation provider and native route transition options; existing guards retained |
| `app/(tabs)/index.tsx`, `app/(tabs)/_layout.tsx` | Independent home sections, account-content reveal and stable tab bar |
| `components/DashboardBankCarousel.tsx` | UI-thread card depth/parallax, selection settling and loop-position correction |
| `components/HomeCarousel.tsx`, `components/PlanningCarousels.tsx` | Section/press/loading motion and foreground-only autoplay |
| `app/(tabs)/expenses.tsx` | Filter press feedback and incoming chart reveal |
| `components/CoachActionMenu.tsx` | Button entrance, shared springs and reduced-motion handling |
| `components/SmartCoachSheet.tsx`, `components/CoachToolSheet.tsx`, `components/CoachAttachmentTray.tsx` | Sheet, press and disclosure motion |
| `src/ThemeExperience.tsx` | Reuse shared preference and theme duration |
| `src/motion/motion.test.cjs`, `src/startup/startup.test.cjs` | Lifecycle, carousel, privacy and navigation regression coverage |
| `HOME_MOTION.md` | Choreography, boundaries, files and validation record |

These changes were compared against task-start snapshots of the dirty worktree, including the existing Copilot remediation and completed splash work. SecurityGate, PIN/biometric logic, session restoration, email verification, transaction logic and backend contracts were not changed.

## Validation

**30 November refinement:** The post-PIN crash was reproduced in the installed Worklets compiler output and corrected by moving a closure-dependent default parameter into the worklet body. Real serialized-worklet regression tests now cover iOS and Android. The user confirmed that the dashboard opens successfully on an iPhone in Expo Go after the correction. TypeScript, targeted ESLint, all **327 tests**, Expo Doctor's **20 checks**, and Android/iOS JavaScript exports passed. See [CRASH_MOTION_REFINEMENT.md](CRASH_MOTION_REFINEMENT.md) for the detailed cause, files and limits. The checks below describe the earlier implementation pass:

- TypeScript passed.
- The full regression suite passed: **325 passed, 0 failed**, including eight motion tests.
- Actual component/hook tests cover unlock/home visibility, owner-scoped entrance lifetime, background/relock/tab behaviour, live reduced-motion changes, handler/ref forwarding, carousel settling/wrapping/removal, timer cleanup, balance privacy and unavailable bank balances.
- Existing startup tests continue to exercise fast/slow initialization, native handoff, interruption, reduced motion and actual guarded route rendering. Only their new presentation imports were stubbed; guard assertions remain intact.
- Focused lint passes for the new primitives and previously clean touched components. The other touched files retain pre-existing lint diagnostics; compare against `.expo/motion-baseline`, not the older Git HEAD containing unrelated remediation changes.
- Android and iOS JavaScript exports passed with the installed Expo/Metro toolchain, React Compiler and Worklets transforms. Both contain the motion provider and card worklets, and the repository-approved staging origin. Exports are local under `.expo/motion-validation`; they are unminified, without Hermes bytecode, and are not APKs, native builds, deployments or device performance measurements.

### Device acceptance still required

The user has confirmed the PIN-to-dashboard retry on an iPhone; no playable reference video, direct device frame traces or physical Android acceptance results were available. Static checks cannot establish smoothness on lower-end hardware. Before release, exercise a representative lower-end Android phone and an iPhone using the existing staging account flows:

1. Cold/warm starts, fast/slow session restoration, correct/incorrect PIN, biometric success/cancellation, onboarding and email-verification routing. Protected screens must never be visible while locked.
2. Home entrance in light/dark mode, 320-point width/tablet/large-text layouts, and reduced motion enabled initially or changed mid-animation. Refresh, tabs, app switching and relock must not replay it.
3. Wallet and multiple banks in both directions, wraparound, rapid taps, interrupted swipes, account removal and rotation. Check account identity, unavailable feeds and hidden balances throughout.
4. Filter changes, attachment disclosure, Coach opening/back dismissal, keyboard positioning and screen-reader controls. Verify existing layouts and action hit targets.
5. Capture UI/JS frame-time traces in an approved release/profile build. Inspect missed-frame bursts during entrance, fast card swipes, concurrent refresh and theme changes; confirm no per-frame React rendering from the entrance or card scroll.

No push, deployment, financial mutation or APK generation was performed.
