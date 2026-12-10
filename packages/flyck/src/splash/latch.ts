/** How long the static launch layer stays, at most, when there is no intro. */
import { DEFAULT_STATIC_MAX_MS } from "../entry/staticSplash";
export { DEFAULT_STATIC_MAX_MS } from "../entry/staticSplash";
import type { ComponentType } from "react";
import { extensionRegistry } from "../extensions/registry";
import type { SplashVideoProps } from "./config";

export interface IntroTiming {
  /** `'ended'` waits for a video intro's end. */
  until?: "ended";
  /** How long the intro shows at least; an image intro is done after it. */
  minDurationMs?: number;
  /** How long the splash shows at most, even while the first load is pending. */
  maxDurationMs: number;
  /** Skips the intro when the system's reduce-motion setting is on. */
  respectReduceMotion?: boolean;
}

export interface SplashLatchOptions {
  intro?: IntroTiming | undefined;
  /** Whether the system's reduce-motion setting is on. */
  reduceMotion?: boolean;
  /** Called once, when the overlay should fade into the first screen. */
  onFade: () => void;
}

export interface SplashLatch {
  /** Whether the intro plays, rather than being skipped under reduced motion. */
  readonly playsIntro: boolean;
  /** Whether the overlay has faded; the latch never re-arms. */
  readonly done: boolean;
  /** The first router load settled: it resolved, redirected or failed. */
  loadSettled(): void;
  /** A video intro played to its end. */
  introEnded(): void;
  /** The video intro cannot play: the static layer stays, capped as if no intro was configured. */
  introFailed(): void;
  dispose(): void;
}

/**
 * Decides once, on cold start, when the splash fades: after the first router load settles and
 * the intro is done, or when the cap runs out. Later loads, such as `router.invalidate()`, never
 * show it again.
 */
export function createSplashLatch(options: SplashLatchOptions): SplashLatch {
  const intro = options.intro;
  const playsIntro = intro !== undefined && !(intro.respectReduceMotion === true && options.reduceMotion === true);
  let loaded = false;
  // An intro that doesn't wait for a video's end and has no minimum is done at once.
  let introDone = !playsIntro || (intro!.until !== "ended" && intro!.minDurationMs === undefined);
  let done = false;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const fade = () => {
    if (done) return;
    done = true;
    for (const timer of timers) clearTimeout(timer);
    options.onFade();
  };
  const check = () => {
    if (loaded && introDone) fade();
  };
  const started = Date.now();
  timers.push(setTimeout(fade, intro?.maxDurationMs ?? DEFAULT_STATIC_MAX_MS));
  if (playsIntro && intro!.until !== "ended" && intro!.minDurationMs !== undefined) {
    timers.push(
      setTimeout(() => {
        introDone = true;
        check();
      }, intro!.minDurationMs),
    );
  }
  return {
    playsIntro,
    get done() {
      return done;
    },
    loadSettled() {
      loaded = true;
      check();
    },
    introEnded() {
      introDone = true;
      check();
    },
    introFailed() {
      introDone = true;
      check();
      if (!done) timers.push(setTimeout(fade, Math.max(0, started + DEFAULT_STATIC_MAX_MS - Date.now())));
    },
    dispose() {
      for (const timer of timers) clearTimeout(timer);
    },
  };
}

/**
 * The video player `@flyck/splash/register` provides, read by name so flyck never imports the
 * package. Rejects when the app does not list `@flyck/splash/plugin`.
 */
export async function loadSplashVideo(): Promise<{ SplashVideo: ComponentType<SplashVideoProps> }> {
  const SplashVideo = extensionRegistry.service<ComponentType<SplashVideoProps>>("splashVideo");
  if (SplashVideo === undefined) {
    throw new Error("the video intro needs @flyck/splash; install it and list @flyck/splash/plugin in app.json.");
  }
  return { SplashVideo };
}

/**
 * Loads the `@flyck/splash` video player. When it fails to load, it warns in development
 * and the static layer stays in its place; resolves to undefined then.
 */
export async function loadIntroVideo<T>(load: () => Promise<T>, latch: SplashLatch): Promise<T | undefined> {
  try {
    return await load();
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("flyck: the @flyck/splash video intro failed to load; showing the static splash.", error);
    }
    latch.introFailed();
    return undefined;
  }
}
