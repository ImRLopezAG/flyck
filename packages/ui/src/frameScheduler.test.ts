import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  createFrameScheduler,
  getFrameScheduler,
  setFrameScheduler,
  type FrameSchedulerOptions,
} from "./frameScheduler";

/** A scheduler on a fake clock: frames and timers run only when the test advances time. */
function harness(options: Partial<FrameSchedulerOptions> = {}) {
  let time = 0;
  let pendingFrame: ((time: number) => void) | undefined;
  const timers: { at: number; run: () => void; id: number }[] = [];
  let nextId = 0;
  const scheduler = createFrameScheduler({
    now: () => time,
    requestFrame: (callback) => {
      pendingFrame = callback;
    },
    setTimer: (run, ms) => {
      const id = nextId++;
      timers.push({ at: time + ms, run, id });
      return id;
    },
    clearTimer: (id) => {
      const index = timers.findIndex((timer) => timer.id === id);
      if (index >= 0) timers.splice(index, 1);
    },
    ...options,
  });
  const advance = (ms: number) => {
    const end = time + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (next === undefined || next.at > end) break;
      timers.shift();
      time = next.at;
      next.run();
    }
    time = end;
  };
  /** Advances one frame at `hz` and runs the slice queued for it. */
  const frame = (hz = scheduler.refreshRate) => {
    advance(1000 / hz);
    const run = pendingFrame;
    pendingFrame = undefined;
    run?.(time);
    return run !== undefined;
  };
  /** A task that takes `ms` of the fake clock. */
  const work = (ms: number, log?: string[], name?: string) => () => {
    time += ms;
    if (log && name) log.push(name);
  };
  return { scheduler, advance, frame, work, now: () => time };
}

afterEach(() => setFrameScheduler(undefined));

describe("frame budget", () => {
  it("is 16.7 ms at 60 Hz and 8.3 ms at 120 Hz, ignoring implausible rates", () => {
    const { scheduler } = harness();
    expect(scheduler.frameBudgetMs()).toBeCloseTo(16.67, 1);
    scheduler.setRefreshRate(120);
    expect(scheduler.frameBudgetMs()).toBeCloseTo(8.33, 1);
    scheduler.setRefreshRate(0);
    scheduler.setRefreshRate(Number.NaN);
    scheduler.setRefreshRate(undefined);
    expect(scheduler.refreshRate).toBe(120);
  });

  it("fits twice as many 1 ms tasks into a 60 Hz slice as into a 120 Hz one", () => {
    const counts: number[] = [];
    for (const hz of [60, 120]) {
      const { scheduler, frame, work } = harness({ refreshRate: hz });
      for (let index = 0; index < 40; index++) scheduler.schedule(work(1), { label: "row" });
      frame();
      counts.push(40 - scheduler.stats().pending);
    }
    // Half the budget per slice: 8.3 ms at 60 Hz, 4.2 ms at 120 Hz.
    expect(counts[0]).toBeGreaterThanOrEqual(7);
    expect(counts[0]).toBeLessThanOrEqual(9);
    expect(counts[1]).toBeGreaterThanOrEqual(3);
    expect(counts[1]).toBeLessThanOrEqual(5);
  });

  it("follows a refresh-rate change between frames (an adaptive display dropping to 60 Hz)", () => {
    const { scheduler, frame, work } = harness({ refreshRate: 120 });
    for (let index = 0; index < 40; index++) scheduler.schedule(work(1), { label: "row" });
    frame();
    const at120 = 40 - scheduler.stats().pending;
    scheduler.setRefreshRate(60);
    frame(60);
    const at60 = 40 - at120 - scheduler.stats().pending;
    expect(at60).toBeGreaterThan(at120);
  });
});

describe("scheduling", () => {
  it("runs visible work before background work, in order, and only after a frame starts", () => {
    const { scheduler, frame } = harness();
    const log: string[] = [];
    scheduler.schedule(() => log.push("b1"), { priority: "background" });
    scheduler.schedule(() => log.push("v1"));
    scheduler.schedule(() => log.push("v2"));
    expect(log).toEqual([]);
    frame();
    expect(log).toEqual(["v1", "v2", "b1"]);
  });

  it("learns a label's cost and stops a slice before a task that would not fit", () => {
    const { scheduler, frame, work } = harness({ refreshRate: 120 });
    const log: string[] = [];
    // The first task of a label always runs; the next is estimated from it.
    scheduler.schedule(work(3, log, "a"), { label: "slow" });
    scheduler.schedule(work(3, log, "b"), { label: "slow" });
    frame();
    expect(log).toEqual(["a"]);
    frame();
    expect(log).toEqual(["a", "b"]);
  });

  it("always makes progress on visible work, one task per frame at least", () => {
    const { scheduler, frame, work } = harness({ refreshRate: 120 });
    const log: string[] = [];
    scheduler.schedule(work(20, log, "huge1"), { label: "huge" });
    scheduler.schedule(work(20, log, "huge2"), { label: "huge" });
    frame();
    frame();
    expect(log).toEqual(["huge1", "huge2"]);
  });

  it("cancels queued work and stops asking for frames once the queue is empty", () => {
    const { scheduler, frame } = harness();
    const log: string[] = [];
    const cancel = scheduler.schedule(() => log.push("x"));
    cancel();
    frame();
    expect(log).toEqual([]);
    expect(frame()).toBe(false);
  });

  it("keeps running after a task throws, and reports the error asynchronously", async () => {
    const { scheduler, frame } = harness();
    const log: string[] = [];
    const errors: unknown[] = [];
    const onError = (error: unknown) => errors.push(error);
    process.on("uncaughtException", onError);
    scheduler.schedule(() => {
      throw new Error("boom");
    });
    scheduler.schedule(() => log.push("after"));
    frame();
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 0));
    process.off("uncaughtException", onError);
    expect(log).toEqual(["after"]);
    expect(errors).toHaveLength(1);
  });
});

describe("pressure", () => {
  it("rises with slow binds over the frame budget at the current refresh rate", () => {
    const { scheduler } = harness({ refreshRate: 120 });
    const levels: number[] = [];
    scheduler.subscribe((level) => levels.push(level));
    // 12 ms fits 60 Hz: no pressure there.
    scheduler.setRefreshRate(60);
    for (let index = 0; index < 10; index++) scheduler.reportWork(12);
    expect(scheduler.pressure()).toBe(0);
    scheduler.setRefreshRate(120);
    for (let index = 0; index < 3; index++) scheduler.reportWork(12);
    expect(scheduler.pressure()).toBe(1);
    for (let index = 0; index < 5; index++) scheduler.reportWork(12);
    expect(scheduler.pressure()).toBe(2);
    expect(levels).toEqual([1, 2]);
  });

  it("recovers one level at a time after quiet periods, and a new miss holds the level", () => {
    const { scheduler, advance } = harness({ refreshRate: 120 });
    for (let index = 0; index < 8; index++) scheduler.reportWork(20);
    expect(scheduler.pressure()).toBe(2);
    advance(500);
    scheduler.reportWork(20);
    advance(500);
    // The miss at 500 ms restarted the quiet period.
    expect(scheduler.pressure()).toBe(2);
    // Critical -> moderate at 1250 ms (750 ms after the last miss), moderate -> normal 750 ms later.
    advance(300);
    expect(scheduler.pressure()).toBe(1);
    advance(699);
    expect(scheduler.pressure()).toBe(1);
    advance(1);
    expect(scheduler.pressure()).toBe(0);
    expect(scheduler.stats().sources).toEqual({});
  });

  it("counts frames that arrive late while work is queued as missed", () => {
    const { scheduler, frame, work } = harness({ refreshRate: 60 });
    // Each task holds the thread for 30 ms, so the next frame starts 46.7 ms after the last one:
    // over 1.5 budgets at 60 Hz.
    for (let index = 0; index < 5; index++) scheduler.schedule(work(30), { label: "long" });
    for (let index = 0; index < 4; index++) frame();
    expect(scheduler.stats().missedFrames).toBe(3);
    expect(scheduler.pressure()).toBe(1);
  });

  it("takes the highest source: memory pressure outlasts frame recovery and clears on its own", () => {
    const { scheduler, advance } = harness({ refreshRate: 60 });
    scheduler.reportPressure("memory", 2, { recoverAfterMs: 5000 });
    for (let index = 0; index < 3; index++) scheduler.reportWork(40);
    expect(scheduler.stats().sources).toEqual({ memory: 2, frame: 1 });
    advance(1000);
    expect(scheduler.stats().sources).toEqual({ memory: 2 });
    expect(scheduler.pressure()).toBe(2);
    advance(4000);
    expect(scheduler.pressure()).toBe(1);
    advance(5000);
    expect(scheduler.pressure()).toBe(0);
    scheduler.reportPressure("thermal", 1, { recoverAfterMs: 0 });
    advance(60_000);
    expect(scheduler.pressure()).toBe(1);
    scheduler.reportPressure("thermal", 0);
    expect(scheduler.pressure()).toBe(0);
  });

  it("sheds background work under critical pressure until recovery, or until it is overdue", () => {
    const { scheduler, frame, advance } = harness({ refreshRate: 120 });
    const log: string[] = [];
    scheduler.reportPressure("memory", 2, { recoverAfterMs: 100 });
    scheduler.schedule(() => log.push("prefetch"), { priority: "background", maxDelayMs: 10_000 });
    scheduler.schedule(() => log.push("bind"));
    frame();
    expect(log).toEqual(["bind"]);
    frame();
    expect(log).toEqual(["bind"]);
    // Critical -> moderate after 100 ms: idle slices take background work again.
    advance(100);
    expect(scheduler.pressure()).toBe(1);
    frame();
    expect(log).toEqual(["bind", "prefetch"]);

    scheduler.reportPressure("memory", 2, { recoverAfterMs: 0 });
    scheduler.schedule(() => log.push("late"), { priority: "background", maxDelayMs: 50 });
    frame();
    expect(log).not.toContain("late");
    advance(50);
    frame();
    expect(log).toContain("late");
  });

  it("shrinks the slice as pressure rises", () => {
    const sliceAt = (level: 0 | 1 | 2) => {
      const { scheduler, frame, work } = harness({ refreshRate: 60 });
      scheduler.reportPressure("memory", level, { recoverAfterMs: 0 });
      for (let index = 0; index < 40; index++) scheduler.schedule(work(1), { label: "row" });
      frame();
      return 40 - scheduler.stats().pending;
    };
    const [normal, moderate, critical] = [sliceAt(0), sliceAt(1), sliceAt(2)];
    expect(normal).toBeGreaterThan(moderate);
    expect(moderate).toBeGreaterThan(critical);
    expect(critical).toBeGreaterThanOrEqual(1);
  });

  it("disposes queued work, timers and listeners", () => {
    const { scheduler, frame, advance } = harness();
    const log: string[] = [];
    scheduler.subscribe(() => log.push("level"));
    scheduler.reportPressure("memory", 1);
    scheduler.schedule(() => log.push("task"));
    scheduler.dispose();
    frame();
    advance(10_000);
    expect(log).toEqual(["level"]);
    expect(scheduler.schedule(() => log.push("late"))).toBeTypeOf("function");
    expect(scheduler.stats().pending).toBe(0);
  });
});

describe("shared instance", () => {
  it("is one scheduler per process, found through a versioned global slot", () => {
    const first = getFrameScheduler();
    expect(getFrameScheduler()).toBe(first);
    expect((globalThis as Record<symbol, unknown>)[Symbol.for("flyck.frameScheduler")]).toBe(first);
    const replacement = harness().scheduler;
    setFrameScheduler(replacement);
    expect(getFrameScheduler()).toBe(replacement);
  });
});

it("runs an overdue background task behind a task still within its delay", () => {
  const { scheduler, frame } = harness();
  const log: string[] = [];
  scheduler.reportPressure("test", 2, { recoverAfterMs: 0 });
  scheduler.schedule(() => log.push("A"), { priority: "background", maxDelayMs: 2000 });
  scheduler.schedule(() => log.push("B"), { priority: "background", maxDelayMs: 0 });
  frame();
  expect(log).toEqual(["B"]);
});
