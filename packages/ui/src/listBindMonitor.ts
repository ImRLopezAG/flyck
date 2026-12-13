// The List's debug warning about slow row binds. A bind renders a row's React content on the UI
// thread, inside the frame that shows it, so a row type that keeps binding over the frame budget
// drops frames while scrolling.
//
// What counts: only binds that updated a recycled cell. A bind that mounted a row into a new cell
// creates its native views (and the first bind of a type also runs its code for the first time, in
// unoptimised JavaScript in a debug build); those are counted apart and never warned about. Slow
// is over the display's frame budget at its refresh rate now, not a fixed 120 Hz one. A warning
// needs a pattern, several slow binds among a type's recent ones, not a session-long tally.

/** One bind as the native List reports it. */
export interface BindSample {
  type: string;
  index: number;
  durationMs: number;
  /** The bind mounted the row into a new cell, creating its native views. */
  created: boolean;
}

export interface BindMonitorOptions {
  /** The display's refresh rate in Hz now, read when a bind may be slow. */
  refreshRate: () => number | undefined;
  /** Shown in the message instead of the internal row type. */
  displayType?: (type: string) => string;
  warn?: (message: string) => void;
  /** Binds per type the rule looks back over. */
  window?: number;
  /** Slow binds within the window that warn. */
  threshold?: number;
}

interface TypeStats {
  /** Whether each of the last `window` counted binds was slow, oldest first. */
  recent: boolean[];
  slowest: { durationMs: number; index: number } | undefined;
  created: number;
  counted: number;
  firstBindMs: number | undefined;
  warned: boolean;
}

/** What one row type's binds looked like, for tests and profiling. */
export interface BindTypeSummary {
  firstBindMs: number | undefined;
  created: number;
  counted: number;
  slowInWindow: number;
}

const DEFAULT_RATE = 60;
/** No display refreshes faster, so a bind under this budget is never slow and skips the rate read. */
const FASTEST_BUDGET_MS = 1000 / 240;

export function frameBudgetMs(refreshRate: number | undefined): { budget: number; rate: number } {
  const rate =
    refreshRate !== undefined && Number.isFinite(refreshRate) && refreshRate >= 10 ? refreshRate : DEFAULT_RATE;
  return { budget: 1000 / rate, rate };
}

export function createBindMonitor(options: BindMonitorOptions) {
  const windowSize = options.window ?? 20;
  const threshold = options.threshold ?? 5;
  const warn = options.warn ?? ((message: string) => console.warn(message));
  const types = new Map<string, TypeStats>();

  const stats = (type: string) => {
    let entry = types.get(type);
    if (entry === undefined) {
      entry = { recent: [], slowest: undefined, created: 0, counted: 0, firstBindMs: undefined, warned: false };
      types.set(type, entry);
    }
    return entry;
  };

  function record(sample: BindSample) {
    const entry = stats(sample.type);
    if (entry.firstBindMs === undefined) entry.firstBindMs = sample.durationMs;
    if (sample.created) {
      entry.created++;
      return;
    }
    entry.counted++;
    let slow = false;
    let rate = DEFAULT_RATE;
    let budget = 1000 / DEFAULT_RATE;
    if (sample.durationMs > FASTEST_BUDGET_MS) {
      ({ budget, rate } = frameBudgetMs(options.refreshRate()));
      slow = sample.durationMs > budget;
    }
    entry.recent.push(slow);
    if (entry.recent.length > windowSize) entry.recent.shift();
    if (slow && (entry.slowest === undefined || sample.durationMs > entry.slowest.durationMs)) {
      entry.slowest = { durationMs: sample.durationMs, index: sample.index };
    }
    if (!slow || entry.warned) return;
    const slowCount = entry.recent.reduce((count, value) => (value ? count + 1 : count), 0);
    if (slowCount < threshold) return;
    entry.warned = true;
    const name = options.displayType?.(sample.type) ?? sample.type;
    const slowest = entry.slowest!;
    warn(
      `[List] ${slowCount} of the last ${entry.recent.length} binds of row type "${name}" took over ` +
        `${budget.toFixed(1)} ms, the frame budget at ${Math.round(rate)} Hz (slowest ${slowest.durationMs.toFixed(1)} ms, ` +
        `at index ${slowest.index}). Only binds that updated a recycled row count; the ${entry.created} that ` +
        "created a row's native views, the type's first included, do not. Debug builds run unoptimised " +
        "JavaScript, so profile the row in a Release build and move repeated work out of its render.",
    );
  }

  function summary(type: string): BindTypeSummary | undefined {
    const entry = types.get(type);
    if (entry === undefined) return undefined;
    return {
      firstBindMs: entry.firstBindMs,
      created: entry.created,
      counted: entry.counted,
      slowInWindow: entry.recent.filter(Boolean).length,
    };
  }

  return { record, summary };
}
