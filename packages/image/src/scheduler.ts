// @flyck/image's side of the frame scheduler flyck's List shares (packages/ui/src/frameScheduler.ts).
// It finds the scheduler through its versioned slot on globalThis rather than an import, so the
// image package needs no dependency on @flyck/ui. Without one (an app with no List yet), deferred
// work runs on a timer and pressure stays normal.

/** The part of the shared scheduler (version 1) the image package uses. */
export interface SharedScheduler {
  readonly version: 1;
  schedule(
    task: () => void,
    options?: { priority?: "visible" | "background"; label?: string; estimateMs?: number; maxDelayMs?: number },
  ): () => void;
  pressure(): 0 | 1 | 2;
  subscribe(listener: (level: 0 | 1 | 2, previous: 0 | 1 | 2) => void): () => void;
  reportPressure(source: string, level: 0 | 1 | 2, report?: { recoverAfterMs?: number }): void;
}

const SLOT = Symbol.for("flyck.frameScheduler");

/** The shared scheduler when a flyck package has created it, else undefined. */
export function sharedScheduler(): SharedScheduler | undefined {
  const found = (globalThis as { [SLOT]?: SharedScheduler })[SLOT];
  return found !== undefined && found.version === 1 ? found : undefined;
}

/** Runs `task` in a frame slice of the shared scheduler, or on a timer without one. */
export function defer(
  task: () => void,
  options: { priority?: "visible" | "background"; label: string; estimateMs?: number },
): () => void {
  const scheduler = sharedScheduler();
  if (scheduler !== undefined) return scheduler.schedule(task, options);
  const handle = setTimeout(task, 0);
  return () => clearTimeout(handle);
}

/** The shared scheduler's pressure now, 0 without one. */
export function pressure(): 0 | 1 | 2 {
  return sharedScheduler()?.pressure() ?? 0;
}

let subscribed: SharedScheduler | undefined;
let unsubscribe: (() => void) | undefined;
const listeners = new Set<(level: 0 | 1 | 2, previous: 0 | 1 | 2) => void>();

/**
 * Listens to pressure changes. The scheduler may appear after the image package loads (the first
 * List creates it), so call `connectPressure` again where it is cheap; it attaches once per scheduler.
 */
export function onPressure(listener: (level: 0 | 1 | 2, previous: 0 | 1 | 2) => void): () => void {
  listeners.add(listener);
  connectPressure();
  return () => void listeners.delete(listener);
}

export function connectPressure() {
  const scheduler = sharedScheduler();
  if (scheduler === subscribed) return;
  unsubscribe?.();
  subscribed = scheduler;
  unsubscribe = scheduler?.subscribe((level, previous) => {
    for (const listener of listeners) listener(level, previous);
  });
}
