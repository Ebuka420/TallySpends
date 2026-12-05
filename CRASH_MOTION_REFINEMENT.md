# Crash fix and motion refinement — 30 November 2026

The user confirmed that the dashboard opens successfully on their iPhone in Expo Go after reloading and entering the PIN. This is the physical-device evidence for the reported post-PIN crash fix. It does not establish Android stability, release-build frame rate, or every authentication path.

## Root cause and correction

The dashboard's `motionProgress` worklet used `duration = MOTION.duration.section` as a default parameter. The installed Expo/Worklets compiler serializes captured variables into a closure restored inside the function body. JavaScript evaluates default parameters before executing that body. On the isolated UI runtime, `MOTION` therefore did not exist when the default was evaluated.

The actual installed transform reproduced `ReferenceError: MOTION is not defined` in an isolated execution context. The same function passed ordinary JavaScript tests because the module's lexical scope was still available there. This explains why previous mocked animation checks missed the failure triggered by dashboard entrance after successful unlock.

`src/motion/tokens.ts` now resolves the optional duration inside the worklet body, after closure restoration. The animation remains enabled. No PIN, biometric, session, verification or backend logic was bypassed or changed.

`src/motion/worklets.test.cjs` compiles the actual tokens with the installed `babel-preset-expo`, separately for iOS and Android, then executes the serialized worklets without the JavaScript module scope. It checks default and explicit durations, every home section, settling and carousel calculations. This protects against the specific failure rather than just testing the untransformed helper.

## Completed presentation changes

- Launch is pure white in both system appearances and uses the existing Aurora brand gradient and original logo master. All eight application themes remain available outside launch.
- The normal branded sequence lasts 2,840 ms: 2,540 ms formation/reveal/hold plus a 300 ms exit. The wordmark finishes at 2,190 ms, leaving a 350 ms completed-composition hold. Initialization proceeds concurrently. Slow initialization holds the final identity; reduced motion and interrupted launches can finish earlier.
- During launch into PIN authentication, the original wallet scales and travels toward the measured 64-point PIN logo frame as the surface fades. Missing measurements fall back to a crossfade. The heading, PIN indicators and keypad enter independently with 60/110/160 ms offsets. The destination cannot receive touches or accessibility focus until launch finishes.
- Successful authentication enters the existing guarded dashboard through a 320 ms native fade. Its header, controls, cards, balance, quick actions, insights, plans, activity, Coach and navigation retain their independent 860 ms overlapping choreography. Lock and logout destinations cover protected content immediately.
- Root financial, account and settings pages inherit a restrained `fade_from_bottom` transition with a shared 320 ms token; tab content uses a 320 ms fade. Coach sheets retain their 280 ms section motion. Reduced motion removes these animations. Native-stack duration support varies by platform; the configured value is not a measured Android duration.
- The existing carousel retains UI-thread scroll depth/parallax, native snapping and discrete account selection. Account-specific information is replaced rather than retaining an outgoing financial snapshot. Unavailable bank feeds are not replaced with user-wide data.

## Other supplied log messages

The repeated SVG warning came from string offset `".42"`, which the installed SVG percentage parser rejects. Both logo renderers now pass the numeric offset `{0.42}`. The onboarding navigator now uses `unstable_settings.anchor` in place of the deprecated `initialRouteName`, keeping the same initial route.

The Expo Go notification capability warnings and RevenueCat Browser Mode message do not identify the post-PIN failure. No dependency or payment integration was changed to suppress them.

The supplied history also contains two earlier `Failed to complete onboarding` errors at `src/store.ts`. That catch deliberately omits sensitive details from logs and rethrows the original error to the completion screen, which displays its message and prevents navigation on failure. The generic log alone does not identify whether registration, local persistence or session setup failed. No registration or financial request was made to reproduce it. If it recurs, capture the completion screen's error message; this separate onboarding issue is not claimed fixed by the PIN correction.

## Files changed in this refinement

| Files | Purpose |
| --- | --- |
| `src/motion/tokens.ts` | Worklet closure fix, shared page duration and PIN stagger tokens |
| `src/motion/Motion.tsx` | Reusable delayed reveal |
| `src/motion/worklets.test.cjs` | Real compiler/isolated-runtime regression coverage |
| `src/motion/motion.test.cjs` | Delay adapter for existing component tests |
| `src/startup/motion.ts` | White background and slower formation timings |
| `src/startup/LaunchPresentation.tsx` | Presentation-only readiness and measured logo target context |
| `components/StartupScreen.tsx` | Formation hold, white appearance and measured PIN handoff |
| `components/AnimatedLaunchMark.tsx` | Brand colours, slower individual masks, valid SVG gradient offset |
| `components/BrandMark.tsx` | Valid numeric SVG gradient offset |
| `components/PinScreen.tsx` | Measured logo frame and independent presentation wrappers; existing input/security handlers retained |
| `app/_layout.tsx` | Launch presentation context and common guarded navigation transitions |
| `app/(tabs)/_layout.tsx` | Reduced-motion-aware tab fade |
| `app/onboarding/_layout.tsx` | Router anchor migration |
| `app.json` | White native splash configuration in both appearances |
| `src/startup/startup.test.cjs` | Updated timing/white-surface checks, reveal gating and immediate lock/logout coverage |
| `scripts/preview-startup.cjs` | Updated real-component storyboard timing |
| `SPLASH_SCREEN.md`, `HOME_MOTION.md`, this report | Sequence, implementation, evidence and remaining acceptance work |

Task-start snapshots in `.expo/refinement-baseline` were used to review edits against the already-dirty Copilot worktree. No unrelated backend changes, dependency changes, push, deployment, prebuild, native binary or APK generation were performed.

## Validation evidence

- TypeScript validation passed, covering the modified JSX structures and component props.
- Targeted ESLint passed for the edited presentation components and shared motion/startup modules.
- Complete local regression suite: **327 passed, 0 failed**. The final additional startup handoff/lock assertions also passed all 10 startup tests.
- Expo Doctor: **20/20 checks passed**.
- iOS and Android JavaScript exports passed through the installed Expo/Metro compiler, including React Compiler and Worklets transforms. Local unminified exports without Hermes bytecode are under `.expo/refinement-validation`; these are not native binaries. Logs: `.expo/refinement-bundle.log` and `.expo/refinement-tests.log`.
- The real-component SVG storyboard was visually inspected at 200, 600, 1,150, 1,700, 2,190 and 2,540 ms. Both appearance choices end on the same white launch surface. This checks logo formation/completeness, not native motion smoothness.
- The user confirmed successful PIN-to-dashboard entry on an iPhone in Expo Go after the worklet fix. No native crash report or physical Android measurement was collected.

## Remaining physical-device verification

Test the refined cold launch and measured PIN handoff on small/large iPhones and representative lower-end Android hardware, including large text, rotation and reduced motion. Confirm there is no duplicate logo, misaligned target, black frame or system-bar seam. Expo Go cannot validate the final native OS splash; the white native configuration takes effect in a future approved native build.

Exercise password and biometric success/cancel/failure, wrong PIN, relock, logout, restored/expired sessions, onboarding completion, email verification and protected deep links. Check that app switching, tab changes and refresh do not restart the complete branded/home entrance and that balances remain hidden when requested. Repeat rapid bank swipes, account changes and concurrent refresh to verify account labels and unavailable feeds.

Measure UI/JS frame times and cold-start latency in an approved release/profile build. The implementation avoids per-frame React updates for launch/home/card motion, but no 60 fps or lower-end-device performance claim is made without those traces.

## Documentation basis

The required [SDK 54 entry point](https://docs.expo.dev/versions/v54.0.0/) was consulted before coding; it redirected to current documentation. The exact [SDK 54 Reanimated documentation source](https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/reanimated.mdx) was also read. Implementation and reproduction use the installed SDK 58.1 / React Native 0.88.1 / Reanimated 4.7.1 / Worklets 0.13.0 toolchain. No downgrade was made.
