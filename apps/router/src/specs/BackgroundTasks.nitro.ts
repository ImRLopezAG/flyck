import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/BackgroundTasks";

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
}
