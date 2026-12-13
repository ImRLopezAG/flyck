import type { InspectedHit, InspectedNativeView, TapCaptureSubscription, TapPoint } from "flyck/kit";
import type { StyledViewSnapshot } from "./styles";

/** The parts of flyck's native `ViewInspector` the tap inspection uses. */
export interface TapInspectorHost {
  captureTap(onTap: (point: TapPoint) => void): TapCaptureSubscription;
  hitTest(x: number, y: number, candidates: unknown[]): Promise<InspectedHit>;
}

/** A native view as the panel shows it, its numbers rounded and its text cut short again here. */
export interface NativeViewReport {
  attached: boolean;
  frame: { x: number; y: number; width: number; height: number };
  nativeClass: string;
  hidden: boolean;
  alpha: number;
  accessibility: { element: boolean; label?: string; hint?: string; role: string; secure: boolean };
}

/** What one picking tap found. */
export interface TapInspectionResult {
  /** Milliseconds since the epoch, when the tap's hit test finished. */
  at: number;
  /** Where the tap landed in window coordinates: points on iOS, dp on Android. */
  point: { x: number; y: number };
  /** The innermost styled view holding the tapped spot, with its own native geometry and accessibility. */
  target?: StyledViewSnapshot & { native: NativeViewReport };
  /** The frontmost native view under the tap, styled or not. */
  hit?: NativeViewReport;
  /**
   * Why there is no target: `unstyled` when no styled view holds the spot, `stale` when the one that
   * did unmounted before the answer came back, `failed` when the native hit test failed.
   */
  missing?: "unstyled" | "stale" | "failed";
}

/** The tap inspection as a window reports it to the panel. */
export interface TapInspectionState {
  /** Whether the device is waiting for a picking tap now. */
  active: boolean;
  /** Why picking cannot start on this build, such as a missing native module. */
  unavailable?: string;
  /** The last pick, kept until the next one starts. */
  result?: TapInspectionResult;
}

/** A mounted styled view and a reader for its native view; see {@link styledViewHandles}. */
export interface StyledViewHandle {
  id: string;
  view: () => unknown;
}

export interface TapInspectionOptions {
  /** Loads the native inspector; called on the first pick only, so an unused inspector costs nothing. */
  host: () => TapInspectorHost | undefined;
  /** The styled views mounted now, with readers for their native views. */
  handles: () => readonly StyledViewHandle[];
  /** A styled view's snapshot now, or undefined once it unmounted. */
  snapshot: (id: string) => StyledViewSnapshot | undefined;
  /** Called whenever {@link TapInspection.state} changes. */
  onChange: () => void;
  now?: () => number;
}

export interface TapInspection {
  /** Waits for one tap on the device, which the app does not receive. Does nothing while waiting. */
  start(): void;
  /** Stops waiting without a tap. A hit test still running is discarded when it returns. */
  stop(): void;
  /** Undefined until the first pick, so windows that never pick send nothing. */
  state(): TapInspectionState | undefined;
  /** Stops and forgets the native inspector, the last result and every view reference. */
  dispose(): void;
}

export const UNAVAILABLE_REASON =
  "Picking needs flyck's native ViewInspector; rebuild the app with this version of flyck.";

const MAX_TEXT = 80;
const MAX_CLASS = 120;
const ROLES = new Set(["button", "header", "link", "image", "text", "none"]);

const clip = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value !== "" ? value.slice(0, max) : undefined;

const rounded = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value * 10) / 10 : 0;

/**
 * A native report the panel can show: numbers finite and rounded, text cut to 80 characters and
 * dropped for secure entry, an unknown role read as `none`. The native side does the same; this
 * keeps a misbehaving or older build from sending more.
 */
export function sanitizeNativeView(view: InspectedNativeView): NativeViewReport {
  const a11y = view.accessibility ?? ({} as Partial<InspectedNativeView["accessibility"]>);
  const secure = a11y.secure === true;
  const label = secure ? undefined : clip(a11y.label, MAX_TEXT);
  const hint = secure ? undefined : clip(a11y.hint, MAX_TEXT);
  return {
    attached: view.attached === true,
    frame: {
      x: rounded(view.frame?.x),
      y: rounded(view.frame?.y),
      width: rounded(view.frame?.width),
      height: rounded(view.frame?.height),
    },
    nativeClass: clip(view.nativeClass, MAX_CLASS) ?? "unknown",
    hidden: view.hidden === true,
    alpha: rounded(view.alpha),
    accessibility: {
      element: a11y.element === true,
      ...(label !== undefined && { label }),
      ...(hint !== undefined && { hint }),
      role: typeof a11y.role === "string" && ROLES.has(a11y.role) ? a11y.role : "none",
      secure,
    },
  };
}

/**
 * Element picking for the devtools Styles panel. A pick asks the native inspector for one tap,
 * hit-tests the window there and reports the innermost styled view holding the spot. Nothing
 * native is loaded, captured or retained until the first pick, and stopping or disposing drops
 * every view reference it held.
 */
export function createTapInspection(options: TapInspectionOptions): TapInspection {
  const now = options.now ?? Date.now;
  let host: TapInspectorHost | undefined;
  let used = false;
  let active = false;
  let unavailable: string | undefined;
  let result: TapInspectionResult | undefined;
  let subscription: TapCaptureSubscription | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  // Bumped by every start, stop and dispose, so an answer for an earlier pick is dropped.
  let generation = 0;

  async function inspect(point: TapPoint, pick: number) {
    // Read the views at the tap, not when picking started: screens may have changed since.
    const handles: string[] = [];
    const views: unknown[] = [];
    for (const handle of options.handles()) {
      const view = handle.view();
      if (view === null || view === undefined) continue;
      handles.push(handle.id);
      views.push(view);
    }
    const tapped = { x: rounded(point.x), y: rounded(point.y) };
    let next: TapInspectionResult;
    try {
      const hit = await host!.hitTest(point.x, point.y, views);
      next = { at: now(), point: tapped, ...(hit.hit !== undefined && { hit: sanitizeNativeView(hit.hit) }) };
      const id = Number.isInteger(hit.candidate) ? handles[hit.candidate] : undefined;
      const snapshot = id === undefined ? undefined : options.snapshot(id);
      if (snapshot !== undefined && hit.target !== undefined) {
        next.target = { ...snapshot, native: sanitizeNativeView(hit.target) };
      } else next.missing = id === undefined ? "unstyled" : "stale";
    } catch {
      next = { at: now(), point: tapped, missing: "failed" };
    } finally {
      // The native views are not needed past the hit test.
      views.length = 0;
    }
    if (pick !== generation) return;
    result = next;
    options.onChange();
  }

  function stop() {
    generation++;
    clearTimeout(timeout);
    const current = subscription;
    subscription = undefined;
    current?.remove();
    if (!active) return;
    active = false;
    options.onChange();
  }

  return {
    start() {
      if (active) return;
      used = true;
      host ??= options.host();
      if (host === undefined) {
        unavailable = UNAVAILABLE_REASON;
        options.onChange();
        return;
      }
      const pick = ++generation;
      active = true;
      result = undefined;
      unavailable = undefined;
      try {
        subscription = host.captureTap((point) => {
          if (pick !== generation) return;
          clearTimeout(timeout);
          active = false;
          subscription = undefined;
          options.onChange();
          void inspect(point, pick);
        });
        // A missing key window or a panel that disappears must not leave a capture armed.
        if (active) timeout = setTimeout(stop, 30_000);
      } catch {
        active = false;
        unavailable = UNAVAILABLE_REASON;
      }
      options.onChange();
    },
    stop,
    state() {
      if (!used) return undefined;
      return {
        active,
        ...(unavailable !== undefined && { unavailable }),
        ...(result !== undefined && { result }),
      };
    },
    dispose() {
      generation++;
      clearTimeout(timeout);
      subscription?.remove();
      subscription = undefined;
      active = false;
      result = undefined;
      host = undefined;
    },
  };
}
