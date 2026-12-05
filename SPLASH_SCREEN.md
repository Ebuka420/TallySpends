# TallySpends animated launch — 29 November 2026

The launch uses the official transparent wallet master (`assets/images/splash-mark-dark.png`) and the existing Aurora logo gradient and wordmark typography. The asset is unchanged. SVG paths act only as reveal masks; all visible wallet pixels come from the original master, including the clasp, stud, three bubbles, sparkle and three upper-right marks. There are no new dependencies.

## Motion sequence

Nominal in-app duration is **2,840 ms**, measured after native handoff and local logo decoding. Initialization runs concurrently. A slow startup holds the finished identity, then fades when the guarded destination is laid out. After five seconds a quiet “Preparing your app…” label replaces ambiguity without an endless loading animation. This timing follows the subsequent request for a 2.5–3 second sequence.

| Time | Motion |
| --- | --- |
| 0–200 ms | A small brand-coloured seed emerges at the centre. |
| 220–1,240 ms | A cubic-eased stroke mask reveals the original wallet outline. |
| 480–1,580 ms | The seed moves into the clasp stud; the clasp draws from 850–1,470 ms and its stud forms from 1,240 ms. |
| 1,000–1,840 ms | The wallet settles from 96.5% to full scale using a critically damped, overshoot-clamped spring. |
| 1,250–2,050 ms | The original lower-left details and upper-right marks form in staggered groups. |
| 1,730–2,190 ms | The existing TallySpends wordmark rises 16 points through an overflow mask and fades in. |
| 2,190–2,540 ms | The completed composition rests for 350 ms. |
| 2,540–2,840 ms | The overlay fades into the guarded destination. For PIN, the logo moves toward its measured destination frame. |

Reduced motion shows the finished composition with no drawing, travel, spring or exit animation. An accessibility preference change during formation cancels that formation. Startup is announced as busy; underlying screens cannot receive touches or accessibility focus until the overlay is removed. The mark scales to available width/height, with a 156-point maximum. The wordmark has a fixed brand size; the slow-start message respects text scaling.

## Native splash and in-app splash

`expo-splash-screen` is held at module scope. Its native configuration is deliberately **background only**, pure white `#FFFFFF` in both appearances. This avoids showing a finished native logo before the animated wallet forms. The installed SDK 58 plugin supports this on Android with a transparent splash drawable and on iOS by removing the storyboard image.

The in-app overlay always uses white and the existing Aurora light brand colours. The saved appearance is applied to the destination and revealed in the final fade. The native surface is hidden only after the opaque React overlay has laid out and a frame has been requested. Native fading is disabled so there are not two competing animations. All eight application themes remain unchanged outside launch.

`LaunchPresentation` shares presentation readiness and the measured PIN logo frame. The PIN heading, indicators and keypad reveal independently with 60/110/160 ms offsets during the handoff. If no logo measurement is available, launch uses a crossfade. These visual signals do not authorize access or change routing.

**The configuration change requires a future approved native build.** An older installed APK still contains its old native splash image; JS updates alone cannot remove it. Expo Go/development builds are not proof of the final native handoff. No APK, prebuild, deployment or EAS build was generated for this change.

## Routing and security

The root starts font loading, intro-status hydration and existing store/session restoration alongside the animation. Once these are ready, it mounts the existing `SecurityGate`, `EmailVerificationProvider` and navigation under the overlay. The overlay waits for destination layout plus two animation frames before it may fade.

The existing `Stack.Protected` conditions are unchanged:

- New signed-out visitor: product introduction.
- Returning signed-out visitor: authentication and existing onboarding routes.
- Restored authenticated session: unlock/PIN or the existing secure-access preparation/error screen.
- Successfully unlocked session: authenticated routes, with the existing email-verification provider and redirect behaviour.

The splash does not read balances, change tokens, authorize biometrics, bypass PIN or alter verification policy. It is never an authentication boundary. The existing guard still prevents financial screens from mounting while locked. Automatic biometric prompts may finish the visual formation early when the app becomes inactive, allowing secure access to proceed without replaying the brand sequence afterward.

Launch completion is held by the root for that mount; app foreground events, authentication changes and theme changes do not restart it. An interrupted formation settles to its finished state. A missing SVG image-load event has a 1.5-second escape path so a decoding problem cannot trap the app. Existing icon-loading failure/retry remains actionable without replaying the animation.

## Changed files

| File | Change |
| --- | --- |
| `components/StartupScreen.tsx` | Coordinated Reanimated timeline, seed, masked wordmark, accessibility, cancellation, hold and exit. |
| `components/AnimatedLaunchMark.tsx` | Original-master alpha mask with independently revealed logo components. |
| `src/startup/motion.ts` | Shared timing, easing and mask geometry. |
| `app/_layout.tsx` | Concurrent guarded destination preparation, native handoff and one-shot overlay lifecycle. Existing route guards and unrelated work retained. |
| `app.json` | Background-only native splash, now white in both appearances; unrelated configuration retained. |
| `src/startup/LaunchPresentation.tsx`, `components/PinScreen.tsx` | Measured logo handoff and independent PIN presentation. |
| `src/startup/startup.test.cjs` | Deterministic tests of the real splash lifecycle and actual navigation guard JSX. |
| `scripts/preview-startup.cjs` | Generates a local storyboard from the real SVG component and original asset, without adding a preview route to the app. |
| `SPLASH_SCREEN.md` | Choreography, implementation, evidence and device acceptance steps. |

## Verification

**30 November refinement:** TypeScript and targeted ESLint passed; the full suite passed **327/327**, Expo Doctor passed **20/20**, and Android/iOS JavaScript exports passed. White formation frames were visually reviewed. The user confirmed PIN-to-dashboard success on an iPhone after the worklet correction. See [CRASH_MOTION_REFINEMENT.md](CRASH_MOTION_REFINEMENT.md) for the root cause, updated file list and remaining device work. The following records the earlier implementation pass:

- TypeScript and targeted ESLint checks passed.
- Final full local Node regression suite: **317 passed, 0 failed**, including **10 startup tests**. The staging API origin was explicitly configured; these are mocked/local tests, not provider or production acceptance.
- Android and iOS development JavaScript bundles compiled through the local Metro server (HTTP 200; 2,481 Android modules and 2,464 iOS modules). No APK or native binary was built. The temporary Metro server was stopped after verification.
- Initial focused session/PIN/biometric-policy/secure-storage/onboarding/email tests: 53 passed.
- Startup tests exercise fast/slow readiness, reduced motion at launch and during drawing, app switching, missing image events, exit cancellation, cleanup, native colours, and first-run/signed-out/locked/unlocked route guards.
- The local web app reached the existing login screen. Light and dark source-rendered keyframes were visually inspected, including intermediate component formation and final logo completeness. Web development logs also include existing notification/Animated compatibility warnings; this is not native acceptance evidence.
- Animation work uses Reanimated shared values and animated SVG props on the UI runtime, with no per-frame React state, JS interval, network call, infinite loop or added font download. Only lifecycle completion crosses to the React runtime. Native frame rate has **not** been measured.

Generate the storyboard with `node scripts/preview-startup.cjs` and open `.expo/startup-preview.html`. It uses the production SVG component with deterministic time samples, not a second hand-drawn logo. It is a visual QA aid, not a native performance benchmark.

## Device acceptance still required

On a future approved release build, record cold launches on Android and iOS in system light/dark mode, including a saved in-app mode opposite to the OS. Check the launch-to-overlay boundary frame by frame for flashes, doubled marks and system-bar seams. Check small phones, large phones, tablets, large accessibility text and reduced motion enabled before and during launch.

Exercise first install, skipped/completed intro, signed-out return, restored/expired sessions, PIN setup, wrong/correct PIN, biometric success/cancel/failure, pending email verification, protected deep links, slow/offline storage/network, icon failure/retry, and background/foreground during and after formation. Confirm protected content never appears before unlock and the brand sequence does not replay on resume.

Use release-device frame tooling to measure UI frame time during masking and the crossfade (target stable 60 fps on a 60 Hz device, approximately 16.7 ms per frame), plus cold-start time before/after. Pay particular attention to SVG masking on lower-end Android devices. Do not infer device performance from Metro compilation, unit tests or the browser storyboard.

## Documentation consulted

The required [SDK 54 URL](https://docs.expo.dev/versions/v54.0.0/) redirected to the latest documentation in this session. The exact [SDK 54 splash source documentation](https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/splash-screen.mdx) was therefore read before coding, alongside [SDK 58 splash documentation](https://docs.expo.dev/versions/v58.0.0/sdk/splash-screen/) and the installed SDK 58 plugin sources. Reanimated [animated props](https://docs.swmansion.com/react-native-reanimated/docs/core/useAnimatedProps/) and [spring configuration](https://docs.swmansion.com/react-native-reanimated/docs/animations/withSpring/) were checked. SDK 58 and all installed package versions remain unchanged.
