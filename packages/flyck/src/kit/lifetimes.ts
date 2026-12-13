// Development lifetime checks: after a screen unmounts, a `Lifetime` scope is disposed or the router
// removes a native screen, checks whether it is let go. Like the perf stream it is live-only,
// carries closed labels, sanitized route ids and counts, never persists, and stays dormant (no
// subscriptions, timers or weak references) until a consumer observes it. Call sites guard on
// `isDevelopment()` so release bundles drop them.
import type { View } from "nitro-ui-renderer/hybrids";
import { loadHybrid } from "../native/hybrid";
import type { NativeViewLifetime, ViewProbe } from "../specs/NativeViewLifetime.nitro";
import type { OutletTree } from "../history/outletHistory";
import { nativeKeyOf, visibleNativeKeys, type NativeState } from "../native/reconciler";
import { isDevelopment, sanitizeRouteId } from "./perf";

/** How long after something ends it must be released before it is reported as retained. */
export const LIFETIME_GRACE_MS = 10_000;
/** The most targets watched at once; past it new ones are reported untracked rather than queued. */
export const LIFETIME_MAX_WATCHED = 128;

/**
 * What ended. `screen` is a flyck screen's JS screen object, which its hooks and handlers capture;
 * `scope` a disposed `Lifetime`; `nativeScreen` a screen in the native navigation state.
 */
export type LifetimeSubject = "screen" | "scope" | "nativeScreen" | "nativeView";
/**
 * How a verdict was reached. `finalizer`: the engine collected the object. `weakRef`: its weak
 * reference was cleared (released) or still resolved (retained) at the grace check. `nativeState`:
 * the native container's navigation state dropped (or still held) the screen; this says nothing
 * about when the platform frees the view itself.
 */
export type LifetimeEvidence = "finalizer" | "weakRef" | "nativeState" | "nativeWeakRef";
export type LifetimeUntrackedReason = "noWeakRefs" | "overCapacity" | "noNativeProbe";
/** Resources a scope still held when disposed, which disposal then released. */
export interface LifetimeHolds {
  timer: number;
  listener: number;
  work: number;
}

interface Base {
  /** Process-local sequence number. */
  id: number;
  /** Milliseconds since the epoch, when the report was made. */
  at: number;
  subject: LifetimeSubject;
}
export type LifetimeReport = Base &
  (
    | {
        kind: "released";
        /** The evidence shows it is gone; see {@link LifetimeEvidence} for what it covers. */
        certainty: "proof";
        evidence: LifetimeEvidence;
        routeId?: string;
        /** Time from its end to the evidence. */
        afterMs: number;
      }
    | {
        kind: "retained";
        /**
         * Still reachable after the grace period. A collector that has not run yet looks the same as a
         * leak, so this is a lead, never a verdict. A later release is reported when it can be seen.
         */
        certainty: "suspect";
        evidence: LifetimeEvidence;
        routeId?: string;
        afterMs: number;
      }
    | {
        kind: "teardown";
        /** What disposal had to release because its owner never did. */
        held: LifetimeHolds;
        /** Cleanups that threw during disposal; their resources may still be attached. */
        failedCleanups: number;
      }
    /** Reported once per observation for each subject and reason, rather than guessing. */
    | { kind: "untracked"; reason: LifetimeUntrackedReason }
  );

type ReportInput = LifetimeReport extends infer R ? (R extends LifetimeReport ? Omit<R, "id" | "at"> : never) : never;

const listeners = new Set<(report: LifetimeReport) => void>();
let nextId = 0;
const untrackedSaid = new Set<string>();

/** Whether a consumer is observing; lifetime checks skip all work otherwise. */
export const lifetimesActive = () => listeners.size > 0 && isDevelopment();

function emit(input: ReportInput) {
  const report = { ...input, id: ++nextId, at: Date.now() } as LifetimeReport;
  for (const listener of listeners) {
    try {
      listener(report);
    } catch {
      // One observer's failure never stops the others.
    }
  }
}
function untracked(subject: LifetimeSubject, reason: LifetimeUntrackedReason) {
  const key = `${subject}:${reason}`;
  if (untrackedSaid.has(key)) return;
  untrackedSaid.add(key);
  emit({ kind: "untracked", subject, reason });
}
const clock = () => Date.now();
const route = (routeId: string | undefined) => (routeId === undefined ? {} : { routeId: sanitizeRouteId(routeId) });

// weak — begin
interface Watch {
  subject: LifetimeSubject;
  routeId: string | undefined;
  endedAt: number;
  ref: WeakRef<object>;
  timer: ReturnType<typeof setTimeout> | undefined;
}
/** Watches by their finalizer token; the token object never references its target. */
const watches = new Map<object, Watch>();
const watchOf = new WeakMap<object, object>();
let registry: FinalizationRegistry<object> | null | undefined;

function finalizers(): FinalizationRegistry<object> | null {
  if (registry === undefined) {
    const Registry = (globalThis as { FinalizationRegistry?: typeof FinalizationRegistry }).FinalizationRegistry;
    registry = typeof Registry === "function" ? new Registry(finalized) : null;
  }
  return registry;
}
function finalized(token: object) {
  const watch = watches.get(token);
  if (watch === undefined) return;
  forget(token, watch);
  emit({
    kind: "released",
    subject: watch.subject,
    certainty: "proof",
    evidence: "finalizer",
    ...route(watch.routeId),
    afterMs: clock() - watch.endedAt,
  });
}
function forget(token: object, watch: Watch) {
  clearTimeout(watch.timer);
  watches.delete(token);
  registry?.unregister(token);
}
function graceCheck(token: object) {
  const watch = watches.get(token);
  if (watch === undefined) return;
  watch.timer = undefined;
  const afterMs = clock() - watch.endedAt;
  const gone = watch.ref.deref() === undefined;
  // A retained target stays watched only while a finalizer can still report its release.
  if (gone || registry == null) forget(token, watch);
  emit({
    kind: gone ? "released" : "retained",
    subject: watch.subject,
    certainty: gone ? "proof" : "suspect",
    evidence: "weakRef",
    ...route(watch.routeId),
    afterMs,
  } as ReportInput);
}

/**
 * Notes that `target` ended (a screen unmounted, a scope was disposed) and checks that it is
 * released: proven by its finalizer or a cleared weak reference, or reported as a suspect after
 * {@link LIFETIME_GRACE_MS}. Ending the same target again restarts its check. A no-op while
 * nobody observes.
 */
export function watchRelease(subject: "screen" | "scope", target: object, routeId?: string) {
  if (!lifetimesActive()) return;
  const Ref = (globalThis as { WeakRef?: typeof WeakRef }).WeakRef;
  if (typeof Ref !== "function") return untracked(subject, "noWeakRefs");
  watchMount(target);
  if (atCapacity()) return untracked(subject, "overCapacity");
  const token = {};
  const watch: Watch = { subject, routeId, endedAt: clock(), ref: new Ref(target), timer: undefined };
  watches.set(token, watch);
  watchOf.set(target, token);
  finalizers()?.register(target, token, token);
  watch.timer = setTimeout(() => graceCheck(token), LIFETIME_GRACE_MS);
}

/** Notes that `target` is live again, as after a StrictMode remount, and drops any pending check. */
export function watchMount(target: object) {
  const token = watchOf.get(target);
  if (token === undefined) return;
  watchOf.delete(target);
  const watch = watches.get(token);
  if (watch !== undefined) forget(token, watch);
}
// weak — end

// Count pending checks across all containers and subjects.
let pendingCount = 0;
const viewTimers = new Set<ReturnType<typeof setTimeout>>();
const atCapacity = () => watches.size + pendingCount + viewTimers.size >= LIFETIME_MAX_WATCHED;

/** Call when a renderer ref detaches. Only the platform's weak handle survives this call. */
export function watchNativeViewRelease(view: View) {
  if (!lifetimesActive()) return;
  if (atCapacity()) return untracked("nativeView", "overCapacity");
  let probe: ViewProbe | undefined;
  try {
    probe = loadHybrid<NativeViewLifetime>("NativeViewLifetime")?.probe(view);
  } catch {
    // A renderer may have already invalidated the ref.
  }
  if (!probe) return untracked("nativeView", "noNativeProbe");
  scheduleViewCheck(probe);
}

// Keep the view argument out of the timer's lexical scope.
function scheduleViewCheck(probe: ViewProbe) {
  const endedAt = clock();
  const timer = setTimeout(() => {
    if (!viewTimers.delete(timer)) return;
    const detail = { subject: "nativeView", evidence: "nativeWeakRef", afterMs: clock() - endedAt } as const;
    try {
      const alive = probe.alive();
      if (typeof alive !== "boolean") return untracked("nativeView", "noNativeProbe");
      if (alive) emit({ ...detail, kind: "retained", certainty: "suspect" });
      else emit({ ...detail, kind: "released", certainty: "proof" });
    } catch {
      untracked("nativeView", "noNativeProbe");
    }
  }, LIFETIME_GRACE_MS);
  viewTimers.add(timer);
}

// native — begin
interface NativeConnection {
  attach(): void;
  detach(): void;
}
const connections = new Set<NativeConnection>();

/** Every native key in a container's state, through nested tab stacks. */
function nativeKeys(state: NativeState | undefined, into = new Set<string>()) {
  for (const route of state?.routes ?? []) {
    const key = nativeKeyOf(route.params);
    if (key !== undefined) into.add(key);
    nativeKeys(route.state, into);
  }
  return into;
}

/**
 * Follows one native container: a screen the router stops showing must leave the container's
 * reported navigation state. Leaving proves the container let it go; still there after
 * {@link LIFETIME_GRACE_MS} is a suspect. Subscribes to the tree only while someone observes.
 */
export function connectNativeLifetimes(tree: Pick<OutletTree, "snapshot" | "subscribe">) {
  let state: NativeState | undefined;
  let stopTree: (() => void) | undefined;
  /** Route ids of the screens the router showed at the last check. */
  let shown = new Map<string, string | undefined>();
  const pending = new Map<
    string,
    { routeId: string | undefined; removedAt: number; timer: ReturnType<typeof setTimeout> | undefined }
  >();
  const clear = () => {
    for (const entry of pending.values()) clearTimeout(entry.timer);
    pendingCount -= pending.size;
    pending.clear();
    shown = new Map();
  };
  const check = () => {
    const next = new Map<string, string | undefined>();
    for (const entries of Object.values(tree.snapshot().outlets)) {
      for (const entry of entries) {
        const leaf = (entry.status === "committed" ? entry : entry.replacing)?.matches?.at(-1) as
          | { routeId?: string }
          | undefined;
        for (const key of visibleNativeKeys([entry])) next.set(key, leaf?.routeId);
      }
    }
    const present = nativeKeys(state);
    for (const [key, entry] of pending) {
      if (next.has(key)) {
        // The router shows it again: nothing to release.
        clearTimeout(entry.timer);
        pending.delete(key);
        pendingCount--;
      } else if (!present.has(key)) {
        clearTimeout(entry.timer);
        pending.delete(key);
        pendingCount--;
        emit({
          kind: "released",
          subject: "nativeScreen",
          certainty: "proof",
          evidence: "nativeState",
          ...route(entry.routeId),
          afterMs: clock() - entry.removedAt,
        });
      }
    }
    // Only screens the router showed count: a key native reports first is not one it removed.
    for (const [key, routeId] of shown) {
      if (next.has(key) || pending.has(key) || !present.has(key)) continue;
      if (atCapacity()) {
        untracked("nativeScreen", "overCapacity");
        continue;
      }
      const entry = { routeId, removedAt: clock(), timer: undefined as ReturnType<typeof setTimeout> | undefined };
      entry.timer = setTimeout(() => {
        entry.timer = undefined;
        emit({
          kind: "retained",
          subject: "nativeScreen",
          certainty: "suspect",
          evidence: "nativeState",
          ...route(routeId),
          afterMs: clock() - entry.removedAt,
        });
      }, LIFETIME_GRACE_MS);
      pending.set(key, entry);
      pendingCount++;
    }
    shown = next;
  };
  const connection: NativeConnection = {
    attach() {
      if (stopTree !== undefined) return;
      stopTree = tree.subscribe(check);
      check();
    },
    detach() {
      stopTree?.();
      stopTree = undefined;
      clear();
    },
  };
  connections.add(connection);
  if (lifetimesActive()) connection.attach();
  return {
    /** The container's latest navigation state; checked only while someone observes. */
    report(next: NativeState | undefined) {
      state = next;
      if (stopTree !== undefined) check();
    },
    dispose() {
      connections.delete(connection);
      connection.detach();
    },
  };
}
// native — end

// scope — begin
/** Called by `Lifetime.dispose`: reports what it still held, then watches it for release. */
export function endScope(scope: object, held: LifetimeHolds, failedCleanups: number) {
  if (!lifetimesActive()) return;
  if (held.timer + held.listener + held.work > 0 || failedCleanups > 0)
    emit({ kind: "teardown", subject: "scope", held: { ...held }, failedCleanups });
  watchRelease("scope", scope);
}
// scope — end

/**
 * Observes lifetime reports from now on. Returns an idempotent function that stops; once the last
 * observer stops, every pending check, timer, finalizer registration and tree subscription goes.
 * A no-op in release builds.
 */
export function observeLifetimes(listener: (report: LifetimeReport) => void): () => void {
  if (!isDevelopment()) return () => {};
  const own = (report: LifetimeReport) => listener(report);
  listeners.add(own);
  if (listeners.size === 1) for (const connection of connections) connection.attach();
  return () => {
    if (!listeners.delete(own) || listeners.size > 0) return;
    for (const [token, watch] of watches) forget(token, watch);
    for (const connection of connections) connection.detach();
    for (const timer of viewTimers) clearTimeout(timer);
    viewTimers.clear();
    untrackedSaid.clear();
    // The next observation looks the runtime's support up again.
    registry = undefined;
  };
}
