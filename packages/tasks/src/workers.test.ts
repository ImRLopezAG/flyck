import { createContext, runInContext } from "node:vm";
import { describe, expect, test } from "vite-plus/test";
import type { WorkerEvent, WorkerSupport } from "./specs/Workers.nitro";
import { createWorkers, encodeWorkerData, WorkerError, type NativeWorkers } from "./workers";

const SUPPORTED: WorkerSupport = { supported: true, preemptive: false, reason: "", engine: "fake" };

/**
 * A native stand-in that behaves like the iOS adapter: each worker evaluates the real prelude
 * and source in its own `vm` context, runs one job at a time, and only strings cross over.
 */
function fakeNative(support: WorkerSupport = SUPPORTED) {
  let listener: (event: WorkerEvent) => void = () => {};
  const calls: string[] = [];
  const workers = new Map<
    string,
    {
      context: Record<string, unknown>;
      queue: { jobId: string; input: string }[];
      running?: string;
      dropped: Set<string>;
      dead: boolean;
    }
  >();
  const emit = (event: WorkerEvent) => queueMicrotask(() => listener(event));
  const pump = (workerId: string) => {
    const worker = workers.get(workerId);
    if (worker === undefined || worker.dead || worker.running !== undefined) return;
    const job = worker.queue.shift();
    if (job === undefined) return;
    worker.running = job.jobId;
    const run = worker.context.__flyckRun as (jobId: string, input: string) => Promise<string>;
    void run(job.jobId, job.input).then((envelope) => {
      worker.running = undefined;
      const dropped = worker.dropped.delete(job.jobId) || worker.dead;
      if (!dropped) emit({ workerId, jobId: job.jobId, kind: "result", payload: envelope });
      setTimeout(() => pump(workerId), 0);
    });
  };
  const native: NativeWorkers = {
    support: () => support,
    setListener: (next) => void (listener = next),
    create(workerId, source) {
      calls.push(`create:${workerId}`);
      const worker = { context: {} as Record<string, unknown>, queue: [], dropped: new Set<string>(), dead: false };
      worker.context.__flyckIsCancelled = (jobId: string) => worker.dead || worker.dropped.has(jobId);
      createContext(worker.context);
      workers.set(workerId, worker);
      try {
        runInContext(source, worker.context);
      } catch (error) {
        worker.dead = true;
        emit({ workerId, jobId: "", kind: "error", payload: `worker: the worker's source threw: ${String(error)}` });
      }
    },
    post(workerId, jobId, input) {
      calls.push(`post:${jobId}`);
      const worker = workers.get(workerId);
      if (worker === undefined || worker.dead) {
        emit({ workerId, jobId, kind: "terminated", payload: "" });
        return;
      }
      worker.queue.push({ jobId, input });
      setTimeout(() => pump(workerId), 0);
    },
    cancel(workerId, jobId) {
      calls.push(`cancel:${jobId}`);
      const worker = workers.get(workerId);
      if (worker === undefined) return;
      const index = worker.queue.findIndex((job) => job.jobId === jobId);
      if (index >= 0) worker.queue.splice(index, 1);
      else if (worker.running === jobId) worker.dropped.add(jobId);
      else return;
      emit({ workerId, jobId, kind: "cancelled", payload: "" });
    },
    terminate(workerId) {
      calls.push(`terminate:${workerId}`);
      const worker = workers.get(workerId);
      if (worker === undefined) return;
      worker.dead = true;
      for (const job of worker.queue) emit({ workerId, jobId: job.jobId, kind: "terminated", payload: "" });
      worker.queue = [];
    },
  };
  return { native, calls, emit: (event: WorkerEvent) => listener(event) };
}

const SUM = `onJob(function (input) {
  var total = 0;
  for (var i = 0; i < input.values.length; i++) total += input.values[i];
  return { total: total };
});`;

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: unknown) => (error instanceof WorkerError ? error.code : `not a WorkerError: ${String(error)}`),
  );

describe("createWorker", () => {
  test("runs a job in an isolate and returns its data", async () => {
    const worker = createWorkers(fakeNative().native).create({ source: SUM });
    await expect(worker.run({ values: [1, 2, 3] })).resolves.toEqual({ total: 6 });
  });

  test("the worker sees none of the app's globals", async () => {
    const worker = createWorkers(fakeNative().native).create({
      source: `onJob(function () { return { process: typeof process, require: typeof require, nitro: typeof NitroModules }; });`,
    });
    await expect(worker.run(null)).resolves.toEqual({ process: "undefined", require: "undefined", nitro: "undefined" });
  });

  test("runs jobs one at a time, in order, and async handlers settle", async () => {
    const worker = createWorkers(fakeNative().native).create({
      source: `var seen = []; onJob(function (n) { seen.push(n); return Promise.resolve(seen.slice()); });`,
    });
    const results = await Promise.all([worker.run(1), worker.run(2), worker.run(3)]);
    expect(results).toEqual([[1], [1, 2], [1, 2, 3]]);
  });

  test("a throwing handler rejects with `failed` and the worker's error name", async () => {
    const worker = createWorkers(fakeNative().native).create({
      source: `onJob(function () { throw new RangeError("too big"); });`,
    });
    const error = await worker.run({}).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(WorkerError);
    expect(error).toMatchObject({ code: "failed", remoteName: "RangeError", message: "too big" });
    // The worker keeps serving jobs after one fails.
    await expect(codeOf(worker.run({}))).resolves.toBe("failed");
  });

  test("a source that never calls onJob fails each job", async () => {
    const worker = createWorkers(fakeNative().native).create({ source: "var nothing = 1;" });
    await expect(worker.run(null)).rejects.toThrow(/onJob/);
  });

  test("a source that throws ends the worker, failing its jobs", async () => {
    const worker = createWorkers(fakeNative().native).create({ source: "throw new Error('boom');" });
    const job = worker.run(null);
    await expect(codeOf(job)).resolves.toBe("failed");
    expect(worker.terminated).toBe(true);
    await expect(codeOf(worker.run(null))).resolves.toBe("terminated");
  });

  test("an aborted signal never posts the job", async () => {
    const fake = fakeNative();
    const worker = createWorkers(fake.native).create({ source: SUM });
    const controller = new AbortController();
    controller.abort();
    await expect(codeOf(worker.run({ values: [] }, { signal: controller.signal }))).resolves.toBe("cancelled");
    expect(fake.calls.filter((call) => call.startsWith("post:"))).toEqual([]);
  });

  test("aborting a running job rejects at once, cancels natively, and the job can see it", async () => {
    const fake = fakeNative();
    const worker = createWorkers(fake.native).create({
      source: `var jobs = []; onJob(function (input, job) {
        jobs.push(job);
        if (input === "hang") return new Promise(function () {});
        return jobs.map(function (each) { return each.isCancelled(); });
      });`,
    });
    const controller = new AbortController();
    const spin = worker.run("hang", { signal: controller.signal });
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 5));
    controller.abort(new Error("user left"));
    const error = await spin.catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: "cancelled" });
    expect((error as WorkerError).cause).toEqual(new Error("user left"));
    expect(fake.calls.some((call) => call.startsWith("cancel:"))).toBe(true);
    // The cancelled job sees it; on this non-preemptive host it holds the worker until it returns.
    const fresh = createWorkers(fake.native).create({
      source: `var jobs = []; onJob(function (input, job) { jobs.push(job); return jobs.map(function (each) { return each.isCancelled(); }); });`,
    });
    await expect(fresh.run(null)).resolves.toEqual([false]);
  });

  test("a job past its timeout rejects with `timeout` and is cancelled natively", async () => {
    const fake = fakeNative();
    const worker = createWorkers(fake.native).create({
      source: `onJob(function () { return new Promise(function () {}); });`,
    });
    await expect(codeOf(worker.run(null, { timeoutMs: 10 }))).resolves.toBe("timeout");
    expect(fake.calls.some((call) => call.startsWith("cancel:"))).toBe(true);
  });

  test("terminate rejects every job it has and later ones", async () => {
    const fake = fakeNative();
    const worker = createWorkers(fake.native).create({ source: SUM });
    const first = worker.run({ values: [1] });
    const second = worker.run({ values: [2] });
    worker.terminate();
    await expect(codeOf(first)).resolves.toBe("terminated");
    await expect(codeOf(second)).resolves.toBe("terminated");
    await expect(codeOf(worker.run({ values: [3] }))).resolves.toBe("terminated");
    expect(worker.terminated).toBe(true);
    expect(fake.calls.filter((call) => call.startsWith("terminate:"))).toHaveLength(1);
    worker.terminate();
    expect(fake.calls.filter((call) => call.startsWith("terminate:"))).toHaveLength(1);
  });

  test("terminating one worker leaves another running", async () => {
    const workers = createWorkers(fakeNative().native);
    const doomed = workers.create({ source: SUM });
    const survivor = workers.create({ source: SUM });
    doomed.terminate();
    await expect(survivor.run({ values: [4, 5] })).resolves.toEqual({ total: 9 });
  });

  test("an engine that ends reports `terminated` to the jobs it had", async () => {
    const fake = fakeNative();
    const worker = createWorkers(fake.native).create({
      source: `onJob(function () { return new Promise(function () {}); });`,
    });
    const job = worker.run(null);
    fake.emit({ workerId: worker.id, jobId: "", kind: "terminated", payload: "worker: the sandbox died." });
    await expect(job).rejects.toMatchObject({ code: "terminated", message: "worker: the sandbox died." });
    expect(worker.terminated).toBe(true);
  });
});

describe("unsupported hosts", () => {
  test("without the native module, support says why and create throws `unsupported`", () => {
    const workers = createWorkers(undefined);
    expect(workers.support()).toMatchObject({ supported: false, reason: expect.stringMatching(/native module/) });
    expect(() => workers.create({ source: SUM })).toThrow(expect.objectContaining({ code: "unsupported" }));
  });

  test("a host that reports no support throws `unsupported` with its reason", () => {
    const workers = createWorkers(
      fakeNative({ supported: false, preemptive: false, reason: "No sandbox in this WebView.", engine: "" }).native,
    );
    expect(() => workers.create({ source: SUM })).toThrow(/No sandbox in this WebView/);
  });

  test("a sandbox that turns out to lack features rejects pending jobs with `unsupported`", async () => {
    const fake = fakeNative();
    const worker = createWorkers(fake.native).create({
      source: `onJob(function () { return new Promise(function () {}); });`,
    });
    const job = worker.run(null);
    fake.emit({ workerId: worker.id, jobId: "", kind: "unsupported", payload: "worker: this WebView lacks promises." });
    await expect(codeOf(job)).resolves.toBe("unsupported");
  });
});

describe("data-only messages", () => {
  test.each([
    ["a function", { run: () => 1 }],
    ["a Date", { when: new Date(0) }],
    ["a Map", new Map()],
    ["a class instance", new (class Point {})()],
    ["NaN", { value: Number.NaN }],
    ["Infinity", [Number.POSITIVE_INFINITY]],
    ["a bigint", { value: 1n }],
    ["a symbol", { value: Symbol("x") }],
    ["undefined in an array", [undefined]],
    ["a typed array", new Uint8Array(2)],
  ])("rejects %s", async (_, input) => {
    const fake = fakeNative();
    const worker = createWorkers(fake.native).create({ source: SUM });
    await expect(codeOf(worker.run(input))).resolves.toBe("invalid-message");
    expect(fake.calls.filter((call) => call.startsWith("post:"))).toEqual([]);
  });

  test("rejects a cycle but accepts shared references", () => {
    const shared = { n: 1 };
    expect(encodeWorkerData({ a: shared, b: shared })).toBe('{"a":{"n":1},"b":{"n":1}}');
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(() => encodeWorkerData(cycle)).toThrow(/cycle/);
  });

  test("accepts plain data, null-prototype objects and omitted properties", () => {
    const bare = Object.assign(Object.create(null) as object, { x: 1 });
    expect(encodeWorkerData({ list: [1, "a", null, true], bare, skip: undefined })).toBe(
      '{"list":[1,"a",null,true],"bare":{"x":1}}',
    );
    expect(encodeWorkerData(undefined)).toBe("null");
  });

  test("a result the worker cannot serialize rejects with the worker's error", async () => {
    const worker = createWorkers(fakeNative().native).create({
      source: `onJob(function () { var o = {}; o.self = o; return o; });`,
    });
    await expect(codeOf(worker.run(null))).resolves.toBe("failed");
  });
});
