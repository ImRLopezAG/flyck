// The frame scheduler flyck's List, Image and other packages share for work that can wait: it runs
// queued tasks in small slices after a frame starts, sized to the display's frame budget (8.3 ms
// at 120 Hz, 16.7 ms at 60 Hz), and tracks pressure: missed frames, slow row binds and memory
// warnings raise it, and quiet time lowers it one step at a time.
//
// Packages reach one instance through a versioned slot on globalThis (`flyck.frameScheduler`), not
// through an import: @flyck/image uses the List's scheduler without depending on @flyck/ui.

/** 0 normal, 1 moderate (shed optional work), 2 critical (only what the next frame needs). */
export type PressureLevel = 0 | 1 | 2;

/**
 * What raised the pressure. `frame` is derived from missed frames and slow binds; the others are
 * reported, such as `memory` from the native list's memory warning.
 */
export type PressureSource = "frame" | "memory" | "thermal" | (string & {});

/** `visible`: work a user is about to see. `background`: work that only gets ahead (prefetch). */
export type TaskPriority = "visible" | "background";

export interface ScheduleOptions {
  priority?: TaskPriority;
  /** Groups tasks for the cost estimate: tasks of one label are timed together. */
  label?: string;
  /** Cost to assume before the label has been timed. Default 1 ms. */
  estimateMs?: number;
  /**
   * Runs the task by then even over budget or under pressure, so nothing waits forever. Default
   * 100 ms for visible tasks, 2000 ms for background ones.
   */
  maxDelayMs?: number;
}

export interface PressureReport {
  /** Steps down one level after this long without a new report. Default 5000 ms; 0 never. */
  recoverAfterMs?: number;
}

export interface FrameSchedulerStats {
  refreshRate: number;
  frameBudgetMs: number;
  pressure: PressureLevel;
  sources: Record<string, PressureLevel>;
  pending: number;
  ran: number;
  missedFrames: number;
}

export interface FrameScheduler {
  readonly version: 1;
  /** Queues a task; the returned function cancels it if it has not run. */
  schedule(task: () => void, options?: ScheduleOptions): () => void;
  /** The display's refresh rate in Hz. Values under 10 Hz or not finite are ignored. */
  setRefreshRate(hz: number | undefined): void;
  readonly refreshRate: number;
  /** 1000 / refreshRate. */
  frameBudgetMs(): number;
  /** Work measured on the thread that draws (a row bind): over the frame budget counts as a miss. */
  reportWork(durationMs: number): void;
  /** Sets a source's pressure; level 0 clears it. */
  reportPressure(source: PressureSource, level: PressureLevel, report?: PressureReport): void;
  /** The highest level of any source. */
  pressure(): PressureLevel;
  /** Called with the new and previous level whenever the overall level changes. */
  subscribe(listener: (level: PressureLevel, previous: PressureLevel) => void): () => void;
  stats(): FrameSchedulerStats;
  /** Cancels queued work, timers and listeners. */
  dispose(): void;
}

export interface FrameSchedulerOptions {
  now?: () => number;
  /** Calls back at the start of the next frame with its timestamp. */
  requestFrame?: (callback: (time: number) => void) => unknown;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  refreshRate?: number;
  /** Binds or frames over budget among the last `window` that raise frame pressure to 1 and 2. */
  missesForModerate?: number;
  missesForCritical?: number;
  window?: number;
  /** Quiet time after the last miss before frame pressure steps down. Default 750 ms. */
  frameRecoveryMs?: number;
}

const DEFAULT_RATE = 60;
const VISIBLE_DELAY = 100;
const BACKGROUND_DELAY = 2000;
/** Fraction of the frame budget a slice may use, by pressure level. */
const SLICE = [0.5, 0.25, 0.125] as const;
/** A frame interval this many budgets long counts as a missed frame. */
const MISSED_INTERVAL = 1.5;

interface Task {
  run: () => void;
  label: string;
  estimate: number;
  due: number;
  background: boolean;
  cancelled: boolean;
}

interface SourceState {
  level: PressureLevel;
  at: number;
  recoverAfterMs: number;
}

export function createFrameScheduler(options: FrameSchedulerOptions = {}): FrameScheduler {
  const now = options.now ?? (() => performance.now());
  const requestFrame =
    options.requestFrame ??
    ((callback: (time: number) => void) =>
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(callback)
        : setTimeout(() => callback(now()), 1000 / rate));
  const setTimer = options.setTimer ?? ((callback: () => void, ms: number) => setTimeout(callback, ms));
  const clearTimer = options.clearTimer ?? ((handle: unknown) => clearTimeout(handle as never));
  const windowSize = options.window ?? 20;
  const forModerate = options.missesForModerate ?? 3;
  const forCritical = options.missesForCritical ?? 8;
  const frameRecovery = options.frameRecoveryMs ?? 750;

  let rate = valid(options.refreshRate) ?? DEFAULT_RATE;
  const visible: Task[] = [];
  const background: Task[] = [];
  /** Exponential average of each label's measured cost, in ms. */
  const costs = new Map<string, number>();
  const sources = new Map<string, SourceState>();
  const listeners = new Set<(level: PressureLevel, previous: PressureLevel) => void>();
  /** Whether each recent bind or frame missed its budget, oldest first. */
  const recent: boolean[] = [];
  let level: PressureLevel = 0;
  let frameRequested = false;
  let lastFrame: number | undefined;
  let recoveryTimer: unknown;
  let disposed = false;
  let ran = 0;
  let missedFrames = 0;

  function valid(hz: number | undefined) {
    return hz !== undefined && Number.isFinite(hz) && hz >= 10 ? hz : undefined;
  }

  const budget = () => 1000 / rate;

  function recompute() {
    let next: PressureLevel = 0;
    for (const state of sources.values()) if (state.level > next) next = state.level;
    if (next === level) return;
    const previous = level;
    level = next;
    for (const listener of listeners) listener(level, previous);
  }

  /** Steps sources down whose quiet time has passed, and arms a timer for the next one. */
  function recover() {
    const time = now();
    let nextDue = Infinity;
    for (const [source, state] of sources) {
      if (state.level === 0 || state.recoverAfterMs <= 0) continue;
      const due = state.at + state.recoverAfterMs;
      if (time >= due) {
        state.level = (state.level - 1) as PressureLevel;
        state.at = time;
        if (source === "frame") recent.length = 0;
        if (state.level === 0) sources.delete(source);
        else nextDue = Math.min(nextDue, time + state.recoverAfterMs);
      } else nextDue = Math.min(nextDue, due);
    }
    recompute();
    if (recoveryTimer !== undefined) clearTimer(recoveryTimer);
    recoveryTimer = undefined;
    if (nextDue !== Infinity && !disposed) {
      recoveryTimer = setTimer(
        () => {
          recoveryTimer = undefined;
          recover();
        },
        Math.max(1, nextDue - time),
      );
    }
  }

  function setSource(source: string, next: PressureLevel, recoverAfterMs: number) {
    if (next === 0) sources.delete(source);
    else sources.set(source, { level: next, at: now(), recoverAfterMs });
    recover();
  }

  /** One bind or frame: a miss over budget raises frame pressure once enough of the window missed. */
  function sample(missed: boolean) {
    recent.push(missed);
    if (recent.length > windowSize) recent.shift();
    if (!missed) return;
    missedFrames++;
    const misses = recent.reduce((count, value) => (value ? count + 1 : count), 0);
    const derived: PressureLevel = misses >= forCritical ? 2 : misses >= forModerate ? 1 : 0;
    const current = sources.get("frame");
    if (current !== undefined) current.at = now();
    if (derived > (current?.level ?? 0)) setSource("frame", derived, frameRecovery);
  }

  function requestSlice() {
    if (frameRequested || disposed || visible.length + background.length === 0) return;
    frameRequested = true;
    requestFrame(slice);
  }

  /** The label's measured cost once it has run, else the task's own estimate. */
  const estimate = (task: Task) => costs.get(task.label) ?? task.estimate;

  function take(queue: Task[], time: number) {
    while (queue.length > 0 && queue[0]!.cancelled) queue.shift();
    const overdue = queue.findIndex((task) => !task.cancelled && time >= task.due);
    return queue[overdue === -1 ? 0 : overdue];
  }

  function slice() {
    frameRequested = false;
    if (disposed) return;
    const start = now();
    // Intervals between slices while work is queued show whether frames arrive on time.
    if (lastFrame !== undefined) sample(start - lastFrame > budget() * MISSED_INTERVAL);
    const deadline = start + budget() * SLICE[level];
    let count = 0;
    for (;;) {
      const time = now();
      const nextVisible = take(visible, time);
      const nextBackground = take(background, time);
      const visibleOverdue = nextVisible !== undefined && time >= nextVisible.due;
      const backgroundOverdue = nextBackground !== undefined && time >= nextBackground.due;
      let queue: Task[] | undefined;
      let task: Task | undefined;
      if (
        nextVisible !== undefined &&
        (visibleOverdue || (!backgroundOverdue && (count === 0 || time + estimate(nextVisible) <= deadline)))
      ) {
        // At least one visible task per frame, even under pressure, so visible work always moves.
        queue = visible;
        task = nextVisible;
      } else if (
        nextBackground !== undefined &&
        (backgroundOverdue ||
          // Background work only fills an idle slice, and waits out critical pressure unless overdue.
          (nextVisible === undefined &&
            level < 2 &&
            (time + estimate(nextBackground) <= deadline || (count === 0 && level === 0))))
      ) {
        queue = background;
        task = nextBackground;
      }
      if (task === undefined || queue === undefined) break;
      queue.splice(queue.indexOf(task), 1);
      const began = now();
      try {
        task.run();
      } catch (error) {
        // One failing task must not stop the others; surface it without unwinding the slice.
        queueMicrotask(() => {
          throw error;
        });
      }
      const spent = now() - began;
      const previous = costs.get(task.label);
      costs.set(task.label, previous === undefined ? spent : previous * 0.7 + spent * 0.3);
      ran++;
      count++;
      // Past the deadline, the rest waits for the next frame; overdue tasks go first there.
      if (now() >= deadline) break;
    }
    if (visible.length + background.length > 0) {
      lastFrame = start;
      requestSlice();
    } else lastFrame = undefined;
  }

  const scheduler: FrameScheduler = {
    version: 1,
    schedule(run, scheduleOptions = {}) {
      if (disposed) return () => {};
      const priority = scheduleOptions.priority ?? "visible";
      const label = scheduleOptions.label ?? "task";
      const isBackground = priority === "background";
      const task: Task = {
        run,
        label,
        estimate: scheduleOptions.estimateMs ?? 1,
        due: now() + (scheduleOptions.maxDelayMs ?? (isBackground ? BACKGROUND_DELAY : VISIBLE_DELAY)),
        background: isBackground,
        cancelled: false,
      };
      (isBackground ? background : visible).push(task);
      requestSlice();
      return () => {
        task.cancelled = true;
      };
    },
    setRefreshRate(hz) {
      const next = valid(hz);
      if (next !== undefined) rate = next;
    },
    get refreshRate() {
      return rate;
    },
    frameBudgetMs: budget,
    reportWork(durationMs) {
      if (!Number.isFinite(durationMs)) return;
      sample(durationMs > budget());
    },
    reportPressure(source, next, report = {}) {
      setSource(source, next, report.recoverAfterMs ?? 5000);
    },
    pressure: () => level,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    stats() {
      const bySource: Record<string, PressureLevel> = {};
      for (const [source, state] of sources) bySource[source] = state.level;
      return {
        refreshRate: rate,
        frameBudgetMs: budget(),
        pressure: level,
        sources: bySource,
        pending: [...visible, ...background].filter((task) => !task.cancelled).length,
        ran,
        missedFrames,
      };
    },
    dispose() {
      disposed = true;
      for (const task of [...visible, ...background]) task.cancelled = true;
      visible.length = 0;
      background.length = 0;
      listeners.clear();
      sources.clear();
      if (recoveryTimer !== undefined) clearTimer(recoveryTimer);
      recoveryTimer = undefined;
    },
  };
  return scheduler;
}

const SLOT = Symbol.for("flyck.frameScheduler");
type Slot = { [SLOT]?: FrameScheduler };

/** The process-wide scheduler every flyck package shares, created on first use. */
export function getFrameScheduler(): FrameScheduler {
  const slot = globalThis as Slot;
  const existing = slot[SLOT];
  if (existing !== undefined && existing.version === 1) return existing;
  const created = createFrameScheduler();
  slot[SLOT] = created;
  return created;
}

/** Replaces the shared scheduler, such as with one on a fake clock in a test. Nothing restores the default. */
export function setFrameScheduler(next: FrameScheduler | undefined) {
  const slot = globalThis as Slot;
  if (slot[SLOT] !== undefined && slot[SLOT] !== next) slot[SLOT].dispose();
  slot[SLOT] = next;
}
