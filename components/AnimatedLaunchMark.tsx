import { useId } from "react";
import Svg, { Circle, ClipPath, Defs, G, Image, LinearGradient, Mask, Path, Rect, Stop } from "react-native-svg";
import Animated, { useAnimatedProps, type SharedValue } from "react-native-reanimated";
import { THEME_PALETTES } from "../src/theme";
import { BRAND_DETAILS, BRAND_RAYS, CLASP_REVEAL, LAUNCH, revealAt, WALLET_CLIP, WALLET_REVEAL } from "../src/startup/motion";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

function Detail({ clock, x, y, radius, start }: { clock: SharedValue<number>; x: number; y: number; radius: number; start: number }) {
  const props = useAnimatedProps(() => ({ r: radius * revealAt(clock.value, start, LAUNCH.detailDuration) }));
  return <AnimatedCircle cx={x} cy={y} r={0} fill="white" animatedProps={props} />;
}
function Ray({ clock, path, start }: { clock: SharedValue<number>; path: string; start: number }) {
  const props = useAnimatedProps(() => ({ opacity: revealAt(clock.value, start, 180), strokeDashoffset: 60 * (1 - revealAt(clock.value, start, LAUNCH.rayDuration)) }));
  return <AnimatedPath d={path} fill="none" stroke="white" strokeWidth={22} strokeLinecap="round"
    strokeDasharray="60 60" strokeDashoffset={60} animatedProps={props} />;
}

/** The original transparent master supplies every contour; no logo paths are redrawn. */
export default function AnimatedLaunchMark({ clock, size, onLoad }: {
  clock: SharedValue<number>; size: number; dark: boolean; onLoad: () => void;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const theme = THEME_PALETTES.aurora.light;
  const wallet = useAnimatedProps(() => ({
    opacity: revealAt(clock.value, LAUNCH.walletStart, 80),
    strokeDashoffset: 620 * (1 - revealAt(clock.value, LAUNCH.walletStart, LAUNCH.walletDuration)),
  }));
  const clasp = useAnimatedProps(() => ({
    opacity: revealAt(clock.value, LAUNCH.claspStart, 80),
    strokeDashoffset: 260 * (1 - revealAt(clock.value, LAUNCH.claspStart, LAUNCH.claspDuration)),
  }));
  const stud = useAnimatedProps(() => ({ r: 13 * revealAt(clock.value, LAUNCH.studStart, LAUNCH.detailDuration) }));
  const complete = useAnimatedProps(() => ({ opacity: clock.value >= LAUNCH.complete ? 1 : 0 }));
  return <Svg width={size} height={size} viewBox="0 0 288 288" aria-hidden={true}>
    <Defs>
      <Mask id={`${id}master`} x={0} y={0} width={288} height={288} maskUnits="userSpaceOnUse" maskType="alpha">
        <Image href={require("../assets/images/splash-mark-dark.png")} width={288} height={288} onLoad={onLoad} />
      </Mask>
      <ClipPath id={`${id}wallet`}><Path d={WALLET_CLIP} /></ClipPath>
      <ClipPath id={`${id}clasp`}><Rect x={128} y={114} width={112} height={70} /></ClipPath>
      {BRAND_RAYS.map((ray, i) => <ClipPath key={i} id={`${id}ray${i}`}><Rect x={ray.x} y={ray.y} width={ray.width} height={ray.height} /></ClipPath>)}
      <Mask id={`${id}reveal`} x={0} y={0} width={288} height={288} maskUnits="userSpaceOnUse" maskType="alpha">
        <G clipPath={`url(#${id}wallet)`}>
          <AnimatedPath d={WALLET_REVEAL} stroke="white" strokeWidth={26} fill="none" strokeLinecap="round"
            strokeDasharray="620 620" strokeDashoffset={620} animatedProps={wallet} />
        </G>
        <G clipPath={`url(#${id}clasp)`}>
          <AnimatedPath d={CLASP_REVEAL} stroke="white" strokeWidth={26} fill="none" strokeLinecap="round"
            strokeDasharray="260 260" strokeDashoffset={260} animatedProps={clasp} />
          <AnimatedCircle cx={172} cy={149} r={0} fill="white" animatedProps={stud} />
        </G>
        {BRAND_DETAILS.map(detail => <Detail key={detail.start} clock={clock} {...detail} />)}
        {BRAND_RAYS.map((ray, i) => <G key={i} clipPath={`url(#${id}ray${i})`}><Ray clock={clock} path={ray.path} start={ray.start} /></G>)}
        <AnimatedRect width={288} height={288} fill="white" opacity={0} animatedProps={complete} />
      </Mask>
      <LinearGradient id={`${id}ink`} x1="0" y1="0" x2="1" y2="1">
        <Stop offset={0} stopColor={theme.logoStart} /><Stop offset={0.42} stopColor={theme.logoMiddle} /><Stop offset={1} stopColor={theme.logoEnd} />
      </LinearGradient>
    </Defs>
    <G mask={`url(#${id}master)`}><Rect width={288} height={288} fill={`url(#${id}ink)`} mask={`url(#${id}reveal)`} /></G>
  </Svg>;
}
