import { describe, expect, it, vi } from "vite-plus/test";
import { createSplashLatch } from "./latch";

describe("splash latch", () => {
  it("fades only once the first load settled and the intro ended, in either order", () => {
    vi.useFakeTimers();
    for (const order of [
      ["load", "intro"],
      ["intro", "load"],
    ] as const) {
      const fade = vi.fn();
      const latch = createSplashLatch({ intro: { until: "ended", maxDurationMs: 10_000 }, onFade: fade });
      for (const event of order) {
        expect(fade).not.toHaveBeenCalled();
        if (event === "load") latch.loadSettled();
        else latch.introEnded();
      }
      expect(fade).toHaveBeenCalledTimes(1);
    }
    vi.useRealTimers();
  });

  it("an intro with minDurationMs is done after that long, without an end event", () => {
    vi.useFakeTimers();
    const fade = vi.fn();
    const latch = createSplashLatch({ intro: { minDurationMs: 800, maxDurationMs: 5000 }, onFade: fade });
    latch.loadSettled();
    vi.advanceTimersByTime(799);
    expect(fade).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fade).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("maxDurationMs fades the overlay while the first load is still pending", () => {
    vi.useFakeTimers();
    const fade = vi.fn();
    createSplashLatch({ intro: { until: "ended", maxDurationMs: 2000 }, onFade: fade });
    vi.advanceTimersByTime(2000);
    expect(fade).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("with no intro, the static layer is capped at 3 seconds by default", () => {
    vi.useFakeTimers();
    const fade = vi.fn();
    createSplashLatch({ onFade: fade });
    vi.advanceTimersByTime(2999);
    expect(fade).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fade).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("under reduced motion with respectReduceMotion, the intro is skipped and the first load decides", () => {
    vi.useFakeTimers();
    const fade = vi.fn();
    const latch = createSplashLatch({
      intro: { until: "ended", maxDurationMs: 10_000, respectReduceMotion: true },
      reduceMotion: true,
      onFade: fade,
    });
    expect(latch.playsIntro).toBe(false);
    latch.loadSettled();
    expect(fade).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("never fades twice or re-arms", () => {
    vi.useFakeTimers();
    const fade = vi.fn();
    const latch = createSplashLatch({ onFade: fade });
    latch.loadSettled();
    latch.loadSettled();
    vi.advanceTimersByTime(5000);
    expect(fade).toHaveBeenCalledTimes(1);
    expect(latch.done).toBe(true);
    vi.useRealTimers();
  });
});
