import { Platform } from "nitro-ui-core";
import { Image, useColorScheme, View } from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import type { AnyFlyck } from "../router/createRouter";
import type { SplashConfig, SplashVideoProps } from "./config";
import { firstLoadSettled } from "../entry/firstLoad";
import { createSplashLatch, loadIntroVideo, loadSplashVideo, type SplashLatch } from "./latch";

export type { SplashConfig, SplashVideoProps } from "./config";

const FADE_MS = 250;
const FADE_STEPS = 10;
const FILL = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;

/**
 * The cold-start splash above every navigator. Its first frame matches the static launch layer,
 * so the native one is hidden as soon as it commits; then the intro plays, and the overlay
 * fades into the first screen once the first load settled and the intro is done. It never
 * comes back.
 */
export function SplashOverlay({
  splash,
  router,
  onFirstFrame,
  onHidden,
  reduceMotion = false,
}: {
  splash: SplashConfig;
  router: AnyFlyck;
  /** Whether the system's reduce-motion setting is on; an intro with `respectReduceMotion` is skipped. */
  reduceMotion?: boolean;
  /** Hides the native launch layer. */
  onFirstFrame: () => void;
  /** Called once, after the fade commits and the overlay no longer covers the content. */
  onHidden?: () => void;
}) {
  const dark = useColorScheme() === "dark";
  const [opacity, setOpacity] = useState(1);
  const notifiedHidden = useRef(false);
  useEffect(() => {
    if (opacity !== 0 || notifiedHidden.current) return;
    notifiedHidden.current = true;
    onHidden?.();
  }, [opacity, onHidden]);
  const [Video, setVideo] = useState<ComponentType<SplashVideoProps> | null>(null);
  const fadeTimer = useRef<ReturnType<typeof setInterval>>(undefined);
  const [latch, setLatch] = useState<SplashLatch>();
  // Made in the effect, so a StrictMode or Fast Refresh re-run gets a live latch, not a disposed one.
  useEffect(() => {
    const next = createSplashLatch({
      intro: splash.intro,
      reduceMotion,
      onFade: () => {
        let step = 0;
        clearInterval(fadeTimer.current);
        fadeTimer.current = setInterval(() => {
          step++;
          setOpacity(Math.max(0, 1 - step / FADE_STEPS));
          if (step >= FADE_STEPS) clearInterval(fadeTimer.current);
        }, FADE_MS / FADE_STEPS);
      },
    });
    setLatch(next);
    void firstLoadSettled(router).then(() => next.loadSettled());
    return () => {
      next.dispose();
      clearInterval(fadeTimer.current);
    };
  }, [router, splash.intro, reduceMotion]);
  const [introStarted, setIntroStarted] = useState(false);
  useLayoutEffect(() => onFirstFrame(), [onFirstFrame]);
  // The intro starts on the frame after the one that matches the native launch layer.
  useEffect(() => setIntroStarted(true), []);
  useEffect(() => {
    if (latch === undefined || !latch.playsIntro || splash.intro?.video === undefined) return;
    void loadIntroVideo(loadSplashVideo, latch).then((module) => {
      if (module !== undefined) setVideo(() => module.SplashVideo);
    });
  }, [splash, latch]);
  if (opacity === 0) return null;
  const intro = latch?.playsIntro === true && introStarted ? splash.intro : undefined;
  const background = (dark ? splash.darkBackgroundColor : undefined) ?? splash.backgroundColor ?? 0xffffffff;
  const image = (dark ? splash.darkImage : undefined) ?? splash.image;
  return (
    <View layout={FILL} style={{ background, opacity }}>
      {image !== undefined && (
        <View layout={{ ...FILL, alignItems: "center", justifyContent: "center" }}>
          <LaunchLogo image={image} />
        </View>
      )}
      {intro?.image !== undefined && (
        <Image image={intro.image} resizeMode={intro.resizeMode ?? "cover"} layout={FILL} />
      )}
      {intro?.video !== undefined && Video !== null && (
        <Video
          source={intro.video}
          resizeMode={intro.resizeMode ?? "cover"}
          onEnd={() => latch?.introEnded()}
          layout={FILL}
        />
      )}
    </View>
  );
}

/**
 * The launch image at the size the native launch layer drew it, so the overlay's first frame
 * matches. iOS centres it at 160 pt. Android's splash screen scales the icon to 288 dp and masks
 * it to a 192 dp circle.
 */
function LaunchLogo({ image }: { image: NonNullable<SplashConfig["image"]> }) {
  if (Platform.OS !== "android") {
    return <Image image={image} resizeMode="contain" layout={{ width: 160, height: 160 }} />;
  }
  return (
    <View
      layout={{ width: 192, height: 192, overflow: "hidden", alignItems: "center", justifyContent: "center" }}
      style={{ cornerRadius: 96 }}
    >
      <Image image={image} resizeMode="contain" layout={{ width: 288, height: 288, flexShrink: 0 }} />
    </View>
  );
}
