import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/BackgroundTasks";

/** The network a scheduled task waits for: `none` runs without one. */
export type TaskNetwork = "none" | "any" | "unmetered";

/** When the OS may run a task: at most every `intervalSeconds`, with the network and power it needs. */
export interface NativeTaskSchedule {
  intervalSeconds: number;
  network: TaskNetwork;
  charging: boolean;
}

/**
 * Runs JavaScript for work the OS starts in the background, with or without a window:
 * `NitroRouterAppDelegate` forwards iOS background tasks, and WorkManager workers forward
 * Android's, on the process's JavaScript runtime.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridBackgroundTasks" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridBackgroundTasks" },
})
export declare class BackgroundTasks extends HybridObject {
  public constructor();
  /**
   * Receives each task run the OS starts, including runs that started before the handler was
   * set, and each run whose OS deadline arrives before it completes.
   */
  setHandler(onRun: (taskId: string, runId: string) => void, onExpire: (runId: string) => void): void;
  /** Reports that a run finished, so the OS can suspend the app again. */
  complete(runId: string, success: boolean): void;
  /**
   * Asks the OS to run `taskId` on `schedule`, replacing its earlier schedule. False when the
   * native project does not list the task, as before `nitro-router setup` ran.
   */
  schedule(taskId: string, schedule: NativeTaskSchedule): boolean;
  /** Stops running `taskId`. */
  cancel(taskId: string): void;
  /**
   * Keeps the app running after it is backgrounded until `endFinish`, returning the token to pass
   * it. `onExpire` is called when the OS ends the extra time first.
   */
  beginFinish(onExpire: () => void): string;
  endFinish(token: string): void;
}
