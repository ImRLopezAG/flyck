import { describe, expect, it, vi } from "vite-plus/test";
import { createSplashLatch, DEFAULT_STATIC_MAX_MS, loadIntroVideo, loadSplashVideo } from "./latch";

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

  it("an image intro without minDurationMs is done at once", () => {
    vi.useFakeTimers();
    const fade = vi.fn();
    const latch = createSplashLatch({ intro: { maxDurationMs: 10_000 }, onFade: fade });
    latch.loadSettled();
    expect(fade).toHaveBeenCalledTimes(1);
    latch.dispose();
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

  it("a video intro that cannot play fades the overlay at the static-layer cap, not the intro's", () => {
    vi.useFakeTimers();
    const fade = vi.fn();
    const latch = createSplashLatch({ intro: { until: "ended", maxDurationMs: 10_000 }, onFade: fade });
    vi.advanceTimersByTime(1000);
    latch.introFailed();
    vi.advanceTimersByTime(DEFAULT_STATIC_MAX_MS - 1001);
    expect(fade).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fade).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("a failed video intro fades as soon as the first load settled", () => {
    vi.useFakeTimers();
    const fade = vi.fn();
    const latch = createSplashLatch({ intro: { until: "ended", maxDurationMs: 10_000 }, onFade: fade });
    latch.introFailed();
    expect(fade).not.toHaveBeenCalled();
    latch.loadSettled();
    expect(fade).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("without @flyck/splash registered, the video player fails to load naming the package", async () => {
    await expect(loadSplashVideo()).rejects.toThrow(/@flyck\/splash/);
  });

  it("a failed @flyck/splash load warns in development and falls back to the static layer", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fade = vi.fn();
    const latch = createSplashLatch({ intro: { until: "ended", maxDurationMs: 10_000 }, onFade: fade });
    const video = await loadIntroVideo(() => Promise.reject(new Error("module missing")), latch);
    expect(video).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("@flyck/splash"), expect.any(Error));
    latch.loadSettled();
    expect(fade).toHaveBeenCalledTimes(1);
    latch.dispose();
    warn.mockRestore();
  });
});

it("keeps an ended video visible until its minimum duration elapses", () => {
  vi.useFakeTimers();
  const fade = vi.fn();
  const latch = createSplashLatch({ intro: { until: "ended", minDurationMs: 800, maxDurationMs: 5000 }, onFade: fade });
  latch.loadSettled();
  vi.advanceTimersByTime(200);
  latch.introEnded();
  expect(fade).not.toHaveBeenCalled();
  vi.advanceTimersByTime(599);
  expect(fade).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(fade).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

it("waits for a video ending after the minimum, then fades immediately", () => {
  vi.useFakeTimers();
  const fade = vi.fn();
  const latch = createSplashLatch({ intro: { until: "ended", minDurationMs: 800, maxDurationMs: 5000 }, onFade: fade });
  latch.loadSettled();
  vi.advanceTimersByTime(1000);
  expect(fade).not.toHaveBeenCalled();
  latch.introEnded();
  expect(fade).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

it("lets the maximum and a failed intro override the minimum", () => {
  vi.useFakeTimers();
  const capped = vi.fn();
  createSplashLatch({
    intro: { until: "ended", minDurationMs: 800, maxDurationMs: 400 },
    onFade: capped,
  }).loadSettled();
  vi.advanceTimersByTime(400);
  expect(capped).toHaveBeenCalledTimes(1);
  const failed = vi.fn();
  const latch = createSplashLatch({
    intro: { until: "ended", minDurationMs: 800, maxDurationMs: 5000 },
    onFade: failed,
  });
  latch.loadSettled();
  latch.introFailed();
  expect(failed).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});
