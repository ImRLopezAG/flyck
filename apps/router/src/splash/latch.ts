/** How long the static launch layer stays, at most, when there is no intro. */
export const DEFAULT_STATIC_MAX_MS = 3000;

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
  let introDone = !playsIntro;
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
    dispose() {
      for (const timer of timers) clearTimeout(timer);
    },
  };
}
