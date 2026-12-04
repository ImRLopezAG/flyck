/** What a background task receives: its id, and a signal that aborts at the OS deadline. */
export interface TaskContext {
  taskId: string;
  signal: AbortSignal;
}

/** A background task's work. */
export type TaskRun = (context: TaskContext) => Promise<void> | void;

/** The native side of background runs: it starts and expires runs, and learns how they ended. */
export interface NativeTaskHost {
  setHandler(onRun: (taskId: string, runId: string) => void, onExpire: (runId: string) => void): void;
  complete(runId: string, success: boolean): void;
  /** Stops scheduling a task. */
  cancel(taskId: string): void;
}

/**
 * Runs each background task the OS starts and reports how it ended. A run whose deadline
 * arrives has its signal aborted, and the native side has already ended it.
 */
export function startTaskDispatch(runs: ReadonlyMap<string, TaskRun>, native: NativeTaskHost) {
  const active = new Map<string, AbortController>();
  native.setHandler(
    (taskId, runId) => {
      const run = runs.get(taskId);
      if (run === undefined) {
        // Its file was removed since the OS scheduled it.
        console.warn(`nitro-router: no background task "${taskId}" in src/tasks/; cancelling it.`);
        native.cancel(taskId);
        native.complete(runId, false);
        return;
      }
      const controller = new AbortController();
      active.set(runId, controller);
      const finish = (success: boolean) => {
        if (active.delete(runId)) native.complete(runId, success);
      };
      Promise.resolve()
        .then(() => run({ taskId, signal: controller.signal }))
        .then(
          () => finish(true),
          (error: unknown) => {
            console.error(`nitro-router: background task "${taskId}" failed:`, error);
            finish(false);
          },
        );
    },
    (runId) => {
      const controller = active.get(runId);
      active.delete(runId);
      controller?.abort(new Error("The background task's time ran out."));
    },
  );
}
