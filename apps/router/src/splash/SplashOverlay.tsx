import { Image, useColorScheme, View } from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { useRouterState } from "../router/hooks";
import type { AnyNitroRouter } from "../router/createRouter";
import type { SplashConfig, SplashVideoProps } from "./config";
import { createSplashLatch, loadIntroVideo } from "./latch";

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
  reduceMotion = false,
}: {
  splash: SplashConfig;
  router: AnyNitroRouter;
  /** Whether the system's reduce-motion setting is on; an intro with `respectReduceMotion` is skipped. */
  reduceMotion?: boolean;
  /** Hides the native launch layer. */
  onFirstFrame: () => void;
}) {
  const dark = useColorScheme() === "dark";
  const [opacity, setOpacity] = useState(1);
  const [Video, setVideo] = useState<ComponentType<SplashVideoProps> | null>(null);
  const fadeTimer = useRef<ReturnType<typeof setInterval>>(undefined);
  const [latch] = useState(() =>
    createSplashLatch({
      intro: splash.intro,
      reduceMotion,
      onFade: () => {
        let step = 0;
        fadeTimer.current = setInterval(() => {
          step++;
          setOpacity(Math.max(0, 1 - step / FADE_STEPS));
          if (step >= FADE_STEPS) clearInterval(fadeTimer.current);
        }, FADE_MS / FADE_STEPS);
      },
    }),
  );
  const [introStarted, setIntroStarted] = useState(false);
  useLayoutEffect(() => onFirstFrame(), [onFirstFrame]);
  // The intro starts on the frame after the one that matches the native launch layer.
  useEffect(() => setIntroStarted(true), []);
  // The first load has settled once the router is idle at a resolved location, after any root
  // middleware, redirect or error.
  const settled = useRouterState({
    router,
    select: (state) => state.status === "idle" && state.resolvedLocation !== undefined,
  });
  useEffect(() => {
    if (settled) latch.loadSettled();
  }, [settled, latch]);
  useEffect(
    () => () => {
      latch.dispose();
      clearInterval(fadeTimer.current);
    },
    [latch],
  );
  useEffect(() => {
    const load = splash.intro?.loadVideo;
    if (!latch.playsIntro || load === undefined) return;
    void loadIntroVideo(load, latch).then((module) => {
      if (module !== undefined) setVideo(() => module.SplashVideo);
    });
  }, [splash, latch]);
  if (opacity === 0) return null;
  const intro = latch.playsIntro && introStarted ? splash.intro : undefined;
  const background = (dark ? splash.darkBackgroundColor : undefined) ?? splash.backgroundColor ?? 0xffffffff;
  const image = (dark ? splash.darkImage : undefined) ?? splash.image;
  return (
    <View layout={FILL} style={{ background, opacity }}>
      {image !== undefined && (
        <View layout={{ ...FILL, alignItems: "center", justifyContent: "center" }}>
          <Image image={image} resizeMode="contain" layout={{ width: 160, height: 160 }} />
        </View>
      )}
      {intro?.image !== undefined && (
        <Image image={intro.image} resizeMode={intro.resizeMode ?? "cover"} layout={FILL} />
      )}
      {intro?.video !== undefined && Video !== null && (
        <Video
          source={intro.video}
          resizeMode={intro.resizeMode ?? "cover"}
          onEnd={() => latch.introEnded()}
          layout={FILL}
        />
      )}
    </View>
  );
}
