import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Workers";

/** What happened to a job, or to the worker itself when `jobId` is empty. */
export type WorkerEventKind = "result" | "cancelled" | "terminated" | "unsupported" | "error";

/**
 * A message from a worker. `payload` is JSON text for `result` (`{"ok":true,"value":…}` or
 * `{"ok":false,"name":…,"error":…}`) and a plain message for `unsupported` and `error`.
 */
export interface WorkerEvent {
  workerId: string;
  jobId: string;
  kind: WorkerEventKind;
  payload: string;
}

/** Whether this host can run isolated workers, and whether it can stop a running job by force. */
export interface WorkerSupport {
  supported: boolean;
  /** True when cancelling or terminating stops a running job's JavaScript, not just its result. */
  preemptive: boolean;
  /** Why workers are unsupported, or empty. */
  reason: string;
  /** The engine that runs workers: `javascriptcore`, `javascriptengine`, or empty. */
  engine: string;
}

/**
 * Runs JavaScript off the UI thread in isolates that share nothing with the app's runtime:
 * JavaScriptCore on a dedicated thread on iOS, and Jetpack JavaScriptEngine's sandbox process on
 * Android. Only JSON text crosses between them.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridWorkers" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridWorkers" },
})
export declare class Workers extends HybridObject {
  public constructor();
  support(): WorkerSupport;
  /** Receives every worker's events, on the app's JavaScript thread. */
  setListener(listener: (event: WorkerEvent) => void): void;
  /** Starts a worker that evaluates `source`; a failure to start arrives as an `error` or `unsupported` event. */
  create(workerId: string, source: string): void;
  /** Queues a job; each worker runs one job at a time, in order. */
  post(workerId: string, jobId: string, input: string): void;
  /** Stops a job: a queued one never runs, and a running one's result is dropped. */
  cancel(workerId: string, jobId: string): void;
  /** Stops the worker and every job it has; each reports `terminated`. */
  terminate(workerId: string): void;
}
