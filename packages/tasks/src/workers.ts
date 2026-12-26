import { loadHybrid } from "./hybrid";
import type { WorkerEvent, WorkerSupport, Workers } from "./specs/Workers.nitro";

export type { WorkerSupport } from "./specs/Workers.nitro";

/** The native worker module, as `createWorker` uses it. */
export interface NativeWorkers {
  support(): WorkerSupport;
  setListener(listener: (event: WorkerEvent) => void): void;
  create(workerId: string, source: string): void;
  post(workerId: string, jobId: string, input: string): void;
  cancel(workerId: string, jobId: string): void;
  terminate(workerId: string): void;
}

/** Why a worker job did not produce a value. */
export type WorkerErrorCode =
  /** The host cannot run isolated workers; see `workerSupport().reason`. */
  | "unsupported"
  /** The job's signal aborted, or `cancel` stopped it. */
  | "cancelled"
  /** The job ran longer than its `timeoutMs`. */
  | "timeout"
  /** The worker was terminated, by `terminate()` or because its engine died. */
  | "terminated"
  /** The job's input was not plain data, or its native result envelope was not JSON. */
  | "invalid-message"
  /** The worker's source, job handler or output JSON serialization threw. */
  | "failed";

export class WorkerError extends Error {
  readonly code: WorkerErrorCode;
  /** The name of the error the worker threw, for `failed`. */
  readonly remoteName: string | undefined;

  constructor(code: WorkerErrorCode, message: string, options?: { cause?: unknown; remoteName?: string }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = "WorkerError";
    this.code = code;
    this.remoteName = options?.remoteName;
  }
}

/** Data a job can take or return: what JSON represents, with no functions, classes or cycles. */
export type WorkerData =
  | null
  | boolean
  | number
  | string
  | readonly WorkerData[]
  | { readonly [key: string]: WorkerData | undefined };

export interface WorkerJobOptions {
  /** Cancels the job: queued, it never runs; running, its result is dropped (and on preemptive hosts it is stopped). */
  signal?: AbortSignal | undefined;
  /** Cancels the job, rejecting with `timeout`, when it has not settled after this many milliseconds. */
  timeoutMs?: number | undefined;
}

export interface CreateWorkerOptions {
  /**
   * The worker's JavaScript: a classic script that calls `onJob((input, job) => output)` once.
   * It runs in an isolate with no access to the app, Nitro, the network, timers or modules;
   * `job.isCancelled()` reports a cancelled or terminated job on hosts that cannot preempt it.
   */
  source: string;
}

export interface IsolatedWorker {
  readonly id: string;
  /** Whether `terminate` ran or the worker's engine died. */
  readonly terminated: boolean;
  /**
   * Runs one job with `input`, which must be plain data (`WorkerData`); jobs run one at a time,
   * in the order they were posted.
   */
  run<T = WorkerData>(input: unknown, options?: WorkerJobOptions): Promise<T>;
  /** Stops the worker; every job it still has rejects with `terminated`. */
  terminate(): void;
}

export interface BackgroundWorkers {
  /** Whether this host runs isolated workers, and whether it can stop a running job by force. */
  support(): WorkerSupport;
  /** Starts a worker. Throws `WorkerError` with code `unsupported` on a host that cannot run one. */
  create(options: CreateWorkerOptions): IsolatedWorker;
}

const MISSING: WorkerSupport = {
  supported: false,
  preemptive: false,
  reason: "The @flyck/tasks native module is not in this build.",
  engine: "",
};

/**
 * Runs inside the isolate before the worker's source. It is the only code both engines share,
 * so native only evaluates scripts and calls `__flyckRun(jobId, inputJson)`, which settles to
 * a JSON envelope string.
 */
export const WORKER_PRELUDE = `(function (g) {
  "use strict";
  var handler = null;
  g.onJob = function (fn) {
    if (typeof fn !== "function") throw new TypeError("onJob: pass a function.");
    if (handler !== null) throw new Error("onJob: a worker has one job handler.");
    handler = fn;
  };
  function envelope(error) {
    var name = error && typeof error.name === "string" ? error.name : "Error";
    var message = error && typeof error.message === "string" ? error.message : String(error);
    return JSON.stringify({ ok: false, name: name, error: message });
  }
  g.__flyckRun = function (jobId, json) {
    var job = {
      jobId: jobId,
      isCancelled: function () {
        return typeof g.__flyckIsCancelled === "function" ? g.__flyckIsCancelled(jobId) === true : false;
      },
    };
    return Promise.resolve()
      .then(function () {
        if (handler === null) throw new Error("The worker's source never called onJob(handler).");
        return handler(JSON.parse(json), job);
      })
      .then(function (value) {
        var text;
        try {
          text = JSON.stringify(value === undefined ? null : value);
        } catch (error) {
          return envelope(error);
        }
        return text === undefined ? '{"ok":true,"value":null}' : '{"ok":true,"value":' + text + "}";
      }, envelope);
  };
})(globalThis);
`;

/** The script native evaluates once when a worker starts. */
export function workerScript(source: string): string {
  return `${WORKER_PRELUDE}\n;${source}\n`;
}

const isPlainObject = (value: object) => {
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
};

/** Checks that `value` is plain data and returns its JSON, or throws `invalid-message`. */
export function encodeWorkerData(value: unknown): string {
  const seen = new Set<object>();
  const visit = (current: unknown, path: string, inArray: boolean): void => {
    if (current === null || typeof current === "string" || typeof current === "boolean") return;
    if (typeof current === "number") {
      if (!Number.isFinite(current)) throw invalid(path, "is not a finite number");
      return;
    }
    if (current === undefined) {
      if (inArray) throw invalid(path, "is undefined");
      return;
    }
    if (typeof current !== "object") throw invalid(path, `is a ${typeof current}`);
    if (seen.has(current)) throw invalid(path, "is a cycle");
    if (Array.isArray(current)) {
      seen.add(current);
      current.forEach((item, index) => visit(item, `${path}[${index}]`, true));
      seen.delete(current);
      return;
    }
    if (!isPlainObject(current)) {
      throw invalid(path, `is a ${current.constructor?.name ?? "non-plain object"}, not plain data`);
    }
    seen.add(current);
    for (const [key, item] of Object.entries(current)) visit(item, `${path}.${key}`, false);
    seen.delete(current);
  };
  // A job with no input sends null.
  visit(value, "input", false);
  return JSON.stringify(value === undefined ? null : value);
}

function invalid(path: string, problem: string) {
  return new WorkerError("invalid-message", `worker: ${path} ${problem}; jobs exchange only JSON data.`);
}

interface PendingJob {
  resolve(value: unknown): void;
  reject(error: WorkerError): void;
}

interface WorkerState {
  terminated: boolean;
  jobs: Map<string, PendingJob>;
}

let sequence = 0;
// Unique across JavaScript reloads too, since native workers outlive a dev reload's runtime.
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(++sequence).toString(36)}`;

/** Isolated workers on a native module; without it, `create` throws `unsupported`. */
export function createWorkers(native: NativeWorkers | undefined): BackgroundWorkers {
  const workers = new Map<string, WorkerState>();
  let listening = false;

  const settleAll = (state: WorkerState, error: WorkerError) => {
    state.terminated = true;
    const jobs = [...state.jobs.values()];
    state.jobs.clear();
    for (const job of jobs) job.reject(error);
  };

  const onEvent = (event: WorkerEvent) => {
    const state = workers.get(event.workerId);
    if (state === undefined) return;
    if (event.jobId === "") {
      // The worker itself: it failed to start, or its engine ended.
      workers.delete(event.workerId);
      const code = event.kind === "unsupported" ? "unsupported" : event.kind === "terminated" ? "terminated" : "failed";
      settleAll(state, new WorkerError(code, event.payload || `worker: the worker ${event.kind}.`));
      return;
    }
    const job = state.jobs.get(event.jobId);
    if (job === undefined) return;
    state.jobs.delete(event.jobId);
    switch (event.kind) {
      case "result": {
        let envelope: { ok: boolean; value?: unknown; name?: string; error?: string };
        try {
          envelope = JSON.parse(event.payload) as typeof envelope;
        } catch (error) {
          job.reject(new WorkerError("invalid-message", "worker: the job's result was not JSON.", { cause: error }));
          return;
        }
        if (envelope.ok) job.resolve(envelope.value ?? null);
        else {
          job.reject(
            new WorkerError("failed", envelope.error ?? "worker: the job failed.", {
              remoteName: envelope.name ?? "Error",
            }),
          );
        }
        return;
      }
      case "cancelled":
        job.reject(new WorkerError("cancelled", "worker: the job was cancelled."));
        return;
      case "terminated":
        job.reject(new WorkerError("terminated", event.payload || "worker: the worker was terminated."));
        return;
      case "unsupported":
        job.reject(new WorkerError("unsupported", event.payload || "worker: this host cannot run the job."));
        return;
      default:
        job.reject(new WorkerError("failed", event.payload || "worker: the job failed."));
    }
  };

  const support = () => {
    if (native === undefined) return MISSING;
    try {
      return native.support();
    } catch (error) {
      return { ...MISSING, reason: `worker: the native module failed to report support: ${String(error)}` };
    }
  };

  return {
    support,
    create({ source }) {
      const supported = support();
      if (native === undefined || !supported.supported) {
        throw new WorkerError(
          "unsupported",
          `worker: isolated workers are unsupported here. ${supported.reason}`.trim(),
        );
      }
      if (typeof source !== "string" || source.trim() === "") {
        throw new WorkerError("failed", "worker: `source` must be the worker's JavaScript.");
      }
      if (!listening) {
        native.setListener(onEvent);
        listening = true;
      }
      const id = nextId("worker");
      const state: WorkerState = { terminated: false, jobs: new Map() };
      workers.set(id, state);
      native.create(id, workerScript(source));

      return {
        id,
        get terminated() {
          return state.terminated;
        },
        run<T = WorkerData>(input: unknown, options: WorkerJobOptions = {}) {
          if (state.terminated) {
            return Promise.reject(new WorkerError("terminated", "worker: the worker was terminated."));
          }
          const { signal, timeoutMs } = options;
          if (signal?.aborted) {
            return Promise.reject(
              new WorkerError("cancelled", "worker: the job was cancelled before it started.", {
                cause: signal.reason,
              }),
            );
          }
          let json: string;
          try {
            json = encodeWorkerData(input);
          } catch (error) {
            return Promise.reject(error);
          }
          const jobId = nextId("job");
          return new Promise<T>((resolve, reject) => {
            let timer: ReturnType<typeof setTimeout> | undefined;
            const cleanup = () => {
              if (timer !== undefined) clearTimeout(timer);
              signal?.removeEventListener("abort", onAbort);
            };
            const stop = (error: WorkerError) => {
              if (!state.jobs.delete(jobId)) return;
              cleanup();
              native.cancel(id, jobId);
              reject(error);
            };
            const onAbort = () =>
              stop(new WorkerError("cancelled", "worker: the job was cancelled.", { cause: signal?.reason }));
            state.jobs.set(jobId, {
              resolve: (value) => (cleanup(), resolve(value as T)),
              reject: (error) => (cleanup(), reject(error)),
            });
            signal?.addEventListener("abort", onAbort, { once: true });
            if (timeoutMs !== undefined) {
              if (!(timeoutMs > 0)) {
                state.jobs.delete(jobId);
                cleanup();
                reject(new WorkerError("failed", "worker: `timeoutMs` must be a positive number."));
                return;
              }
              timer = setTimeout(
                () => stop(new WorkerError("timeout", `worker: the job did not finish within ${timeoutMs} ms.`)),
                timeoutMs,
              );
            }
            native.post(id, jobId, json);
          });
        },
        terminate() {
          if (state.terminated) return;
          workers.delete(id);
          settleAll(state, new WorkerError("terminated", "worker: the worker was terminated."));
          native.terminate(id);
        },
      };
    },
  };
}

let shared: BackgroundWorkers | undefined;
const sharedWorkers = () => (shared ??= createWorkers(loadHybrid<Workers>("Workers")));

/**
 * Starts a worker that runs JavaScript in an isolate off the UI thread: JavaScriptCore on a
 * dedicated thread on iOS, and Jetpack JavaScriptEngine's sandbox process on Android.
 */
export const createWorker = (options: CreateWorkerOptions): IsolatedWorker => sharedWorkers().create(options);

/** Whether this host runs isolated workers; check it before `createWorker` to offer a fallback. */
export const workerSupport = (): WorkerSupport => sharedWorkers().support();
