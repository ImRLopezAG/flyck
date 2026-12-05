import { nativeNotifications } from "./native";

/** What a silent push handler receives: the payload's custom data, and a signal that aborts at the OS deadline. */
export interface SilentPush {
  /** The payload's custom data. For APNs every key except `aps`; for FCM the message's `data`. */
  data: Record<string, unknown>;
  signal: AbortSignal;
}

/** A silent push handler. The app stays awake until the returned promise settles, or the OS deadline arrives. */
export type SilentPushHandler = (push: SilentPush) => Promise<void> | void;

/** The native side of silent pushes: it hands over each push and learns how it ended. */
export interface NativeSilentPushHost {
  setSilentHandler(onPush: (pushId: string, data: string) => void, onExpire: (pushId: string) => void): void;
  completeSilent(pushId: string, success: boolean): void;
}

function parseData(json: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Runs every handler in `handlers` for each silent push the native side delivers and reports how
 * the push ended: successful when every handler resolved. A push whose deadline arrives has its
 * signal aborted, and the native side has already ended it.
 */
export function createSilentPushes(native: NativeSilentPushHost) {
  const handlers = new Set<SilentPushHandler>();
  const active = new Map<string, AbortController>();
  let attached = false;

  const attach = () => {
    if (attached) return;
    attached = true;
    native.setSilentHandler(
      (pushId, json) => {
        const controller = new AbortController();
        active.set(pushId, controller);
        const data = parseData(json);
        const runs = [...handlers].map((handler) =>
          Promise.resolve().then(() => handler({ data, signal: controller.signal })),
        );
        void Promise.allSettled(runs).then((results) => {
          for (const result of results) {
            if (result.status === "rejected")
              console.error("nitro-router: a silent push handler failed:", result.reason);
          }
          // An expired push was already ended natively.
          if (active.delete(pushId))
            native.completeSilent(
              pushId,
              results.every((r) => r.status === "fulfilled"),
            );
        });
      },
      (pushId) => {
        const controller = active.get(pushId);
        active.delete(pushId);
        controller?.abort(new Error("The silent push's time ran out."));
      },
    );
  };

  return {
    onSilentPush(handler: SilentPushHandler): () => void {
      handlers.add(handler);
      attach();
      return () => {
        handlers.delete(handler);
      };
    },
  };
}

let shared: ReturnType<typeof createSilentPushes> | undefined;

/**
 * Runs `handler` for each silent push (`content-available` on iOS, a data-only message on
 * Android), also when the push starts the app in the background with no window. Call it where
 * the bundle evaluates, such as a route file or `src/tasks/`, not inside a component: a push
 * that wakes the app finds the handler only if it was added during startup. A push that arrives
 * while the app is in the foreground runs the handler once. Returns a function that stops it.
 *
 * `handler` has about 20 seconds on Android and 30 on iOS; `signal` aborts at the deadline.
 * Without nitro-router's native module this does nothing.
 */
export function onSilentPush(handler: SilentPushHandler): () => void {
  const native = nativeNotifications();
  if (native === undefined) return () => undefined;
  shared ??= createSilentPushes(native);
  return shared.onSilentPush(handler);
}
