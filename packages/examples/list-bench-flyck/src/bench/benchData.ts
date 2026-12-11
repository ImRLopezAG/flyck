// The list benchmark's data and workload, shared verbatim by the three benchmark apps:
// packages/examples/list-bench-flyck (flyck List), list-bench-flashlist (FlashList v2) and
// list-bench-legendlist (Legend List). No imports, so Metro and NitroUI's bundler both take it as
// is. See docs/research/list-benchmark.md.
//
// Every row's height is decided here, not measured: text bubbles draw a fixed number of lines at a
// fixed line height, photos a fixed size. All three lists can then be compared on the same layout,
// and the blank-area probe knows where every row is without asking the list.

/** A monotonic clock in ms. React Native and NitroUI both provide `performance`; RN's types do not declare it. */
const clock = () => (globalThis as { performance?: { now(): number } }).performance?.now() ?? Date.now();
const now = clock;

export const BENCH_SEED = 20261209;
export const BENCH_MESSAGES = 10_000;

/** Row geometry, in points. */
export const GEOMETRY = {
  gap: 4,
  padV: 8,
  padH: 10,
  line: 22,
  fontSize: 16,
  meta: 16,
  metaFontSize: 11,
  photoWidth: 220,
  photoInset: 4,
  side: 10,
} as const;

export type BenchMessage = {
  readonly id: number;
  readonly key: string;
  readonly me: boolean;
  readonly time: string;
  readonly kind: "text" | "photo";
  readonly text: string;
  /** Lines a text bubble shows (1–5). */
  readonly lines: number;
  /** Which of the three bundled photos, for photo rows. */
  readonly photo: number;
  readonly photoHeight: number;
  /** The row's exact height. */
  readonly height: number;
};

/** mulberry32: a small, fast, seeded PRNG. Same sequence on Hermes everywhere. */
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = (
  "the a to and of in is it you that he was for on are with as I his they be at one have this from or had by " +
  "word but what some we can out other were all there when up use your how said an each she which do their time " +
  "if will way about many then them write would like so these her long make thing see him two has look more day " +
  "could go come did number sound no most people my over know water than call first who may down side been now find " +
  "lunch tomorrow meeting photo trip weekend coffee train late sorry great thanks okay sure later tonight dinner"
).split(" ");

function sentence(next: () => number, chars: number) {
  let text = "";
  while (text.length < chars) {
    const word = WORDS[Math.floor(next() * WORDS.length)]!;
    text += text === "" ? word[0]!.toUpperCase() + word.slice(1) : ` ${word}`;
  }
  return `${text}.`;
}

export function textRowHeight(lines: number) {
  return GEOMETRY.gap + GEOMETRY.padV + lines * GEOMETRY.line + GEOMETRY.meta + GEOMETRY.padV;
}
export function photoRowHeight(photoHeight: number) {
  return GEOMETRY.gap + 2 * GEOMETRY.photoInset + photoHeight + GEOMETRY.meta;
}

/** The whole conversation, oldest first. Message `id` 0 is the oldest. */
export function generateMessages(count = BENCH_MESSAGES, seed = BENCH_SEED): BenchMessage[] {
  const next = random(seed);
  const out: BenchMessage[] = [];
  let me = false;
  let minutes = 8 * 60;
  for (let id = 0; id < count; id++) {
    if (next() < 0.35) me = !me;
    minutes = (minutes + 1 + Math.floor(next() * 6)) % (24 * 60);
    const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    if (next() < 0.12) {
      const photo = Math.floor(next() * 3);
      const photoHeight = [220, 275, 147][photo]!;
      out.push({
        id,
        key: `m${id}`,
        me,
        time,
        kind: "photo",
        text: "",
        lines: 0,
        photo,
        photoHeight,
        height: photoRowHeight(photoHeight),
      });
    } else {
      const lines = 1 + Math.min(4, Math.floor(-Math.log(1 - next()) * 1.2));
      const text = sentence(next, lines * 30 + Math.floor(next() * 20));
      out.push({
        id,
        key: `m${id}`,
        me,
        time,
        kind: "text",
        text,
        lines,
        photo: 0,
        photoHeight: 0,
        height: textRowHeight(lines),
      });
    }
  }
  return out;
}

/** A message that arrives during the append scenario, after the conversation's last one. */
export function incomingMessage(index: number, seed = BENCH_SEED): BenchMessage {
  const next = random(seed + 7919 * (index + 1));
  const lines = 1 + Math.floor(next() * 3);
  const id = BENCH_MESSAGES + index;
  return {
    id,
    key: `m${id}`,
    me: false,
    time: "23:59",
    kind: "text",
    text: sentence(next, lines * 30),
    lines,
    photo: 0,
    photoHeight: 0,
    height: textRowHeight(lines),
  };
}

export type Scenario = "cold" | "scroll" | "fling" | "slow" | "prepend" | "append";
export const SCENARIOS: readonly Scenario[] = ["cold", "scroll", "fling", "slow", "prepend", "append"];

/** The workload, identical for every list. Times in ms, distances in points. */
export const WORKLOAD = {
  /**
   * FlashList's useBenchmark scroll, reimplemented from its documented behaviour: a non-animated
   * scrollToOffset every animation frame, moving 7 points per elapsed millisecond ("very fast
   * scrolls on Android/iOS typically move content 7px every millisecond"), from one end of the
   * list to the other and back.
   */
  scrollPointsPerMs: 7,
  /** How far the scroll goes from the newest message (about 1,500 rows): 21 s each way at 7 pt/ms. */
  scrollSpanPoints: 150_000,
  /** Fast flings: this many animated jumps from the newest message to the oldest. */
  flings: 40,
  flingIntervalMs: 700,
  /**
   * Slow continuous scroll toward older messages, for this long. In points per millisecond, not
   * per frame: a list whose JavaScript runs at 30 fps would otherwise scroll half as far.
   */
  slowPointsPerMs: 0.36,
  slowDurationMs: 20_000,
  /**
   * Prepend: start with the newest messages and scroll up. The runner, not each list's
   * onStartReached, loads a page whenever fewer than prependAheadViewports viewports of rows remain
   * above the viewport, so every list gets the same pages at the same scroll positions.
   */
  prependAheadViewports: 1,
  prependInitial: 200,
  prependPage: 50,
  /** Points per millisecond (14 per frame at 60 Hz). */
  prependPointsPerMs: 0.84,
  prependDurationMs: 30_000,
  /** Append: one message per second while pinned to the bottom. */
  appendCount: 60,
  appendIntervalMs: 1_000,
  /** Settle time before and after a scenario. */
  settleMs: 1_500,
} as const;

/** Exact offsets of each row's top, plus the total length at the end. */
export function prefixOffsets(messages: readonly BenchMessage[]) {
  const starts = new Float64Array(messages.length + 1);
  for (let index = 0; index < messages.length; index++) starts[index + 1] = starts[index]! + messages[index]!.height;
  return starts;
}

/** The rows a viewport at `offset` shows, as [first, last] indices, from exact offsets. */
export function visibleRange(starts: Float64Array, offset: number, viewport: number, leading = 0): [number, number] {
  const count = starts.length - 1;
  if (count <= 0) return [0, -1];
  const top = offset - leading;
  const bottom = top + viewport;
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= top) lo = mid;
    else hi = mid - 1;
  }
  let last = lo;
  while (last + 1 < count && starts[last + 1]! < bottom) last++;
  return [lo, last];
}

/**
 * Frame and blank-area statistics, collected the same way in all three apps: a
 * requestAnimationFrame loop records frame intervals, and on each frame the probe checks whether
 * every row in the viewport (from exact offsets) has committed its content.
 */
export type VisibleRow = { key: string; shown: number };

export class BenchProbe {
  intervals: number[] = [];
  /** Frames with any blank area: a "blank flash". */
  blankFrames = 0;
  blankRowFrames = 0;
  /** FlashList's onBlankArea metrics, in points: summed over frames, and the largest single frame. */
  cumulativeBlankArea = 0;
  maxBlankArea = 0;
  frames = 0;
  renders = 0;
  /** FlashList's JS FPS monitor: frames counted in one-second windows; the lowest window is minFPS. */
  private windowStart = 0;
  private windowFrames = 0;
  minWindowFps = Number.POSITIVE_INFINITY;
  private last = 0;
  private running = false;
  readonly mounted = new Set<string>();

  constructor(
    private readonly visible: () => readonly VisibleRow[] | undefined,
    private readonly now: () => number = clock,
  ) {}

  start() {
    this.running = true;
    this.last = 0;
    this.windowStart = this.now();
    this.windowFrames = 0;
    const tick = () => {
      if (!this.running) return;
      const t = this.now();
      if (this.last !== 0) this.intervals.push(t - this.last);
      this.last = t;
      this.frames++;
      this.windowFrames++;
      if (t - this.windowStart >= 1000) {
        this.minWindowFps = Math.min(this.minWindowFps, (this.windowFrames * 1000) / (t - this.windowStart));
        this.windowStart = t;
        this.windowFrames = 0;
      }
      const rows = this.visible();
      if (rows !== undefined) {
        let missing = 0;
        let blank = 0;
        for (const row of rows) {
          if (this.mounted.has(row.key)) continue;
          missing++;
          blank += row.shown;
        }
        if (missing > 0) {
          this.blankFrames++;
          this.blankRowFrames += missing;
          this.cumulativeBlankArea += blank;
          this.maxBlankArea = Math.max(this.maxBlankArea, blank);
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
  }

  /** Frame interval statistics against the display's own interval (the median). */
  summary() {
    const sorted = [...this.intervals].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 16.7;
    const budget = Math.max(8, Math.min(median, 17));
    let janky = 0;
    let dropped = 0;
    for (const interval of this.intervals) {
      if (interval > budget * 1.5) janky++;
      dropped += Math.max(0, Math.round(interval / budget) - 1);
    }
    const total = this.intervals.reduce((a, b) => a + b, 0);
    return {
      frames: this.frames,
      frameBudgetMs: round(budget),
      jankyFrames: janky,
      droppedFrames: dropped,
      fps: total > 0 ? round((this.intervals.length * 1000) / total) : 0,
      minFps: round(
        Number.isFinite(this.minWindowFps) ? this.minWindowFps : total > 0 ? (this.intervals.length * 1000) / total : 0,
      ),
      cumulativeBlankArea: Math.round(this.cumulativeBlankArea),
      maxBlankArea: Math.round(this.maxBlankArea),
      p95FrameMs: round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
      maxFrameMs: round(sorted.at(-1) ?? 0),
      blankFrames: this.blankFrames,
      blankRowFrames: this.blankRowFrames,
      rowRenders: this.renders,
    };
  }
}

const round = (value: number) => Math.round(value * 10) / 10;

/** The result one run of one scenario posts to the collector. */
export type BenchResult = {
  list: string;
  platform: string;
  scenario: Scenario;
  run: number;
  port?: number;
  startedAt: number;
  durationMs: number;
  metrics: Record<string, number>;
};

/**
 * Where results go: scripts/run-list-bench.ts listens on this port (adb reverse on Android). Each
 * driver of a parallel run passes its own port in the deep link, because iOS simulators share the
 * host's loopback.
 */
export const COLLECTOR_PORT = 8095;
const collector = (port: number | undefined, path: "result" | "phase") =>
  `http://localhost:${port ?? COLLECTOR_PORT}/${path}`;

export async function postResult(result: BenchResult) {
  const body = JSON.stringify(result);
  console.log(`BENCH_RESULT ${body}`);
  try {
    await fetch(collector(result.port, "result"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
  } catch {
    // The log line above is the fallback.
  }
}

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------------------------
// The workload runner. Each app gives it an adapter over its list; everything else is shared.
// ---------------------------------------------------------------------------------------------

export interface BenchAdapter {
  scrollToOffset(offset: number, animated: boolean): void;
  /** The list's latest scroll offset, from its onScroll. */
  offset(): number;
  /** The list's viewport height. */
  viewport(): number;
  /** Space above the first row (content padding). */
  leading(): number;
  /** The list's own content length from its last scroll event, or 0 when unknown. */
  content?(): number;
  messages(): readonly BenchMessage[];
  setMessages(messages: BenchMessage[]): void;
}

export type RunParams = { list: string; platform: string; scenario: Scenario; run: number; port?: number };

/** Posts a phase to the driver and waits for its answer, so it can reset its counters first. */
async function phase(name: string, params: RunParams) {
  try {
    await fetch(collector(params.port, "phase"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phase: name, ...params }),
    });
  } catch {
    // No driver: a manual run.
  }
}

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export function initialMessages(scenario: Scenario, all: BenchMessage[]) {
  return scenario === "prepend" ? all.slice(all.length - WORKLOAD.prependInitial) : all;
}

/** State the row components, the list callbacks and the runner share. */
export class BenchSession {
  readonly probe: BenchProbe;
  readonly all = generateMessages();
  private starts = prefixOffsets([]);
  private startsFor: readonly BenchMessage[] | undefined;
  prepending = false;
  private prepends: { renders: number; existingRerenders: number }[] = [];
  private existing = new Set<string>();
  private existingRerenders = 0;
  firstRowsAt = 0;
  readonly mountedAt = Date.now();
  adapter: BenchAdapter | undefined;

  constructor() {
    this.probe = new BenchProbe(() => this.visibleRows());
  }

  private offsets() {
    const messages = this.adapter!.messages();
    if (this.startsFor !== messages) {
      this.startsFor = messages;
      this.starts = prefixOffsets(messages);
    }
    return this.starts;
  }

  /**
   * Space before the first row. A list may add its own (FlashList v2 adds space to start rendering
   * from the bottom), so it is the list's reported content length minus the rows' exact total
   * when the list reports one, else the adapter's padding.
   */
  leading() {
    const adapter = this.adapter!;
    const content = adapter.content?.() ?? 0;
    const rows = this.offsets()[adapter.messages().length]!;
    return content > 0 ? Math.max(0, content - rows) : adapter.leading();
  }

  visibleRows(): VisibleRow[] | undefined {
    const adapter = this.adapter;
    if (adapter === undefined || adapter.viewport() <= 0) return undefined;
    const messages = adapter.messages();
    const starts = this.offsets();
    const leading = this.leading();
    const offset = adapter.offset();
    const viewport = adapter.viewport();
    const [first, last] = visibleRange(starts, offset, viewport, leading);
    const rows: VisibleRow[] = [];
    for (let index = first; index <= last; index++) {
      const top = starts[index]! + leading - offset;
      const bottom = starts[index + 1]! + leading - offset;
      const shown = Math.min(bottom, viewport) - Math.max(top, 0);
      if (shown > 0) rows.push({ key: messages[index]!.key, shown });
    }
    return rows;
  }

  /** Row components call this on every render. */
  rendered(key: string) {
    this.probe.renders++;
    if (this.existing.has(key)) this.existingRerenders++;
  }
  /** Row components call these when their content for a key commits, and when it goes. */
  mounted(key: string) {
    this.probe.mounted.add(key);
    if (this.firstRowsAt === 0) this.firstRowsAt = Date.now();
  }
  unmounted(key: string) {
    this.probe.mounted.delete(key);
  }

  contentLength() {
    return this.offsets()[this.adapter!.messages().length]! + this.leading();
  }

  /** Loads the next page of older messages in the prepend scenario. Driven by the runner. */
  async loadOlder() {
    const adapter = this.adapter;
    if (this.prepending || adapter === undefined) return;
    const current = adapter.messages();
    const firstId = current[0]?.id ?? 0;
    if (firstId === 0) return;
    this.prepending = true;
    const page = this.all.slice(Math.max(0, firstId - WORKLOAD.prependPage), firstId);
    // The page is measured alone: the runner does not scroll while it applies.
    await frame();
    this.existing = new Set(current.map((message) => message.key));
    const renders = this.probe.renders;
    this.existingRerenders = 0;
    adapter.setMessages([...page, ...current]);
    await wait(300);
    this.prepends.push({ renders: this.probe.renders - renders, existingRerenders: this.existingRerenders });
    this.existing = new Set();
    this.prepending = false;
  }

  async run(params: RunParams): Promise<BenchResult> {
    const startedAt = Date.now();
    const metrics: Record<string, number> = {};
    while (this.firstRowsAt === 0 || this.adapter === undefined || this.adapter.viewport() <= 0) await wait(16);
    const adapter = this.adapter;
    metrics.firstRowsEpochMs = this.firstRowsAt;
    metrics.firstRowsSinceJsMs = this.firstRowsAt - this.mountedAt;
    await wait(WORKLOAD.settleMs);
    if (params.scenario === "cold") {
      return { ...params, startedAt, durationMs: Date.now() - startedAt, metrics };
    }
    await phase("start", params);
    const began = now();
    this.probe.start();
    if (params.scenario === "scroll") {
      // FlashList's useBenchmark pattern: newest to oldest and back, unanimated, every frame.
      const total = this.contentLength();
      const bottom = Math.max(0, total - adapter.viewport());
      const top = Math.max(0, bottom - WORKLOAD.scrollSpanPoints);
      for (const [from, to] of [
        [bottom, top],
        [top, bottom],
      ] as const) {
        let offset = from;
        let last = now();
        adapter.scrollToOffset(offset, false);
        while (offset !== to) {
          await frame();
          const t = now();
          const step = WORKLOAD.scrollPointsPerMs * (t - last);
          last = t;
          offset = to < from ? Math.max(to, offset - step) : Math.min(to, offset + step);
          adapter.scrollToOffset(offset, false);
        }
      }
    } else if (params.scenario === "fling") {
      const total = this.contentLength();
      const step = total / WORKLOAD.flings;
      let target = Math.max(0, total - adapter.viewport());
      for (let fling = 0; fling < WORKLOAD.flings; fling++) {
        target = Math.max(0, target - step);
        adapter.scrollToOffset(target, true);
        await wait(WORKLOAD.flingIntervalMs);
      }
      metrics.reachedTop = adapter.offset() <= 1 ? 1 : 0;
    } else if (params.scenario === "slow" || params.scenario === "prepend") {
      const speed = params.scenario === "slow" ? WORKLOAD.slowPointsPerMs : WORKLOAD.prependPointsPerMs;
      const duration = params.scenario === "slow" ? WORKLOAD.slowDurationMs : WORKLOAD.prependDurationMs;
      let offset = adapter.offset();
      const end = now() + duration;
      let last = now();
      let followed = 0;
      while (now() < end) {
        await frame();
        const t = now();
        const step = speed * (t - last);
        last = t;
        if (this.prepending) {
          offset = adapter.offset();
          continue;
        }
        if (params.scenario === "prepend" && this.prepends.length > followed) {
          // The page has applied and the list has kept its rows in place: continue from there.
          followed = this.prepends.length;
          offset = adapter.offset();
        }
        if (
          params.scenario === "prepend" &&
          adapter.offset() - this.leading() < adapter.viewport() * WORKLOAD.prependAheadViewports &&
          (adapter.messages()[0]?.id ?? 0) > 0
        ) {
          void this.loadOlder();
          continue;
        }
        // The runner owns the offset. It re-reads the list's offset only after a prepend (above),
        // which moves it to keep the rows in place. Following onScroll every frame snapped a list
        // whose scroll events arrive a few frames late (React Native's JS thread at 30 fps) back to
        // where it had been, so it barely moved.
        offset = Math.max(0, offset - step);
        adapter.scrollToOffset(offset, false);
      }
      if (params.scenario === "prepend") {
        const renders = this.prepends.map((entry) => entry.renders).sort((a, b) => a - b);
        const existing = this.prepends.map((entry) => entry.existingRerenders).sort((a, b) => a - b);
        metrics.prepends = this.prepends.length;
        metrics.rendersPerPrependMedian = renders[Math.floor(renders.length / 2)] ?? 0;
        metrics.existingRerendersPerPrependMedian = existing[Math.floor(existing.length / 2)] ?? 0;
        metrics.messagesLoaded = adapter.messages().length;
      }
    } else if (params.scenario === "append") {
      let pinned = 0;
      for (let index = 0; index < WORKLOAD.appendCount; index++) {
        await wait(WORKLOAD.appendIntervalMs / 2);
        adapter.setMessages([...adapter.messages(), incomingMessage(index)]);
        await wait(WORKLOAD.appendIntervalMs / 2);
        if (adapter.offset() + adapter.viewport() >= this.contentLength() - 2) pinned++;
      }
      metrics.pinnedAfterAppend = pinned;
      metrics.appends = WORKLOAD.appendCount;
    }
    this.probe.stop();
    metrics.scenarioMs = Math.round(now() - began);
    Object.assign(metrics, this.probe.summary());
    return { ...params, startedAt, durationMs: Date.now() - startedAt, metrics };
  }
}

export function parseRunParams(query: Record<string, unknown>, list: string, platform: string): RunParams {
  const scenario =
    typeof query.scenario === "string" && (SCENARIOS as readonly string[]).includes(query.scenario)
      ? (query.scenario as Scenario)
      : "cold";
  const port = Number(query.port);
  return {
    list,
    platform,
    scenario,
    run: Number(query.run ?? 1) || 1,
    ...(Number.isInteger(port) && port > 0 ? { port } : {}),
  };
}
