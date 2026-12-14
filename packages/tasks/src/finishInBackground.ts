import { nativeBackgroundTasks, type NativeBackgroundTasks } from "./registry";

/** Runs work that keeps going after the app is backgrounded, and returns its result. */
export type FinishInBackground = <T>(work: (signal: AbortSignal) => Promise<T>) => Promise<T>;

/** `finishInBackground` on a native module, or one that just runs the work without it. */
export function createFinishInBackground(native: NativeBackgroundTasks | undefined): FinishInBackground {
  return async (work) => {
    const controller = new AbortController();
    if (native === undefined) return work(controller.signal);
    const token = native.beginFinish(() => controller.abort(new Error("The background time ran out.")));
    try {
      return await work(controller.signal);
    } finally {
      native.endFinish(token);
    }
  };
}

/**
 * Keeps the app running while `work` finishes after it is backgrounded: iOS background time
 * (about 30 seconds) and expedited WorkManager work on Android. `signal` aborts when the OS ends
 * the extra time first. On Android, continuing after Activity teardown requires the patched
 * Nitro UI runtime. The worker waits up to ten minutes. A process restart loses the closure.
 */
export const finishInBackground: FinishInBackground = (work) => createFinishInBackground(nativeBackgroundTasks())(work);
