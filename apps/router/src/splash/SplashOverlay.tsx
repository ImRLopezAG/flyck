import { Image, useColorScheme, View } from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useState, type ComponentType } from "react";
import type { AnyNitroRouter } from "../router/createRouter";
import type { SplashConfig, SplashVideoProps } from "./config";
import { createSplashLatch } from "./latch";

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
}: {
  splash: SplashConfig;
  router: AnyNitroRouter;
  /** Hides the native launch layer. */
  onFirstFrame: () => void;
}) {
  const dark = useColorScheme() === "dark";
  const [opacity, setOpacity] = useState(1);
  const [Video, setVideo] = useState<ComponentType<SplashVideoProps> | null>(null);
  const [latch] = useState(() =>
    createSplashLatch({
      intro: splash.intro,
      onFade: () => {
        let step = 0;
        const timer = setInterval(() => {
          step++;
          setOpacity(Math.max(0, 1 - step / FADE_STEPS));
          if (step >= FADE_STEPS) clearInterval(timer);
        }, FADE_MS / FADE_STEPS);
      },
    }),
  );
  // The first frame matches the native launch layer; the intro starts on the next one.
  const [started, setStarted] = useState(false);
  useLayoutEffect(() => onFirstFrame(), [onFirstFrame]);
  useEffect(() => setStarted(true), []);
  useEffect(() => {
    // The first load has settled once the router is idle at a resolved location, after any
    // root middleware, redirect or error.
    const store = router.stores.__store as unknown as {
      subscribe(listener: () => void): { unsubscribe(): void } | (() => void);
    };
    const check = () => {
      if (router.state.status === "idle" && router.state.resolvedLocation !== undefined) latch.loadSettled();
    };
    check();
    const subscription = store.subscribe(check);
    return () => {
      if (typeof subscription === "function") subscription();
      else subscription.unsubscribe();
      latch.dispose();
    };
  }, [router, latch]);
  useEffect(() => {
    const load = splash.intro?.loadVideo;
    if (!latch.playsIntro || load === undefined) return;
    void load().then((module) => setVideo(() => module.SplashVideo));
  }, [splash, latch]);
  if (opacity === 0) return null;
  const intro = latch.playsIntro && started ? splash.intro : undefined;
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
