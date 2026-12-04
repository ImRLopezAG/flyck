import { describe, expect, test, vi } from "vite-plus/test";
import { startTaskDispatch, type NativeTaskHost, type TaskRun } from "./dispatch";

/** The native module's side: it starts runs, expires them and records how they completed. */
function fakeHost() {
  let onRun: (taskId: string, runId: string) => void = () => {};
  let onExpire: (runId: string) => void = () => {};
  const completed: [string, boolean][] = [];
  const host: NativeTaskHost = {
    setHandler(run, expire) {
      onRun = run;
      onExpire = expire;
    },
    complete: (runId, success) => void completed.push([runId, success]),
    cancel: () => {},
  };
  return {
    host,
    completed,
    start: (taskId: string, runId: string) => onRun(taskId, runId),
    expire: (runId: string) => onExpire(runId),
  };
}

const settle = () => new Promise<void>((resolve) => setTimeout(() => resolve(), 0));

describe("background task dispatch", () => {
  test("runs the named task and completes it successfully", async () => {
    const native = fakeHost();
    const seen: string[] = [];
    startTaskDispatch(new Map<string, TaskRun>([["sync", ({ taskId }) => void seen.push(taskId)]]), native.host);
    native.start("sync", "run-1");
    await settle();
    expect(seen).toEqual(["sync"]);
    expect(native.completed).toEqual([["run-1", true]]);
  });

  test("a task that throws completes unsuccessfully and reports the error", async () => {
    const native = fakeHost();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    startTaskDispatch(
      new Map<string, TaskRun>([
        [
          "sync",
          async () => {
            throw new Error("offline");
          },
        ],
      ]),
      native.host,
    );
    native.start("sync", "run-1");
    await settle();
    expect(native.completed).toEqual([["run-1", false]]);
    expect(String(error.mock.calls[0])).toContain("offline");
    error.mockRestore();
  });

  test("a task the bundle does not have completes unsuccessfully", async () => {
    const native = fakeHost();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    startTaskDispatch(new Map(), native.host);
    native.start("gone", "run-1");
    await settle();
    expect(native.completed).toEqual([["run-1", false]]);
    warn.mockRestore();
  });

  test("the OS deadline aborts the run's signal, and the run does not complete again", async () => {
    const native = fakeHost();
    let signal: AbortSignal | undefined;
    let finish = () => {};
    const run: TaskRun = (context) => {
      signal = context.signal;
      return new Promise<void>((resolve) => (finish = resolve));
    };
    startTaskDispatch(new Map([["sync", run]]), native.host);
    native.start("sync", "run-1");
    await settle();
    expect(signal?.aborted).toBe(false);
    native.expire("run-1");
    expect(signal?.aborted).toBe(true);
    finish();
    await settle();
    expect(native.completed).toEqual([]);
  });
});
