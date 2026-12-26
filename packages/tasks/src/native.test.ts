import { describe, expect, test, vi } from "vite-plus/test";
import { defineTask } from "./defineTask";
import { createFinishInBackground } from "./finishInBackground";
import { registerTasks, type NativeBackgroundTasks } from "./registry";
import { createTransfers, type NativeTransfers, type TransferResult } from "./transfers";

function fakeTasks(listed = true) {
  const scheduled: unknown[] = [];
  const cancelled: string[] = [];
  const ended: string[] = [];
  let expire = () => {};
  let onRun: (taskId: string, runId: string) => void = () => {};
  const native: NativeBackgroundTasks = {
    setHandler: (run) => void (onRun = run),
    complete: () => {},
    schedule: (taskId, schedule) => (scheduled.push([taskId, schedule]), listed),
    cancel: (taskId) => void cancelled.push(taskId),
    beginFinish: (onExpire) => ((expire = onExpire), "token-1"),
    endFinish: (token) => void ended.push(token),
  };
  return { native, scheduled, cancelled, ended, expire: () => expire(), start: (id: string) => onRun(id, "run-1") };
}

const settle = () => new Promise<void>((resolve) => setTimeout(() => resolve(), 0));

describe("registerTasks", () => {
  test("schedules each task file's Task in seconds, with its network and charging needs", () => {
    const fake = fakeTasks();
    registerTasks(
      {
        sync: { Task: defineTask({ schedule: { every: "15m", network: "unmetered" }, run: () => {} }) },
        nightly: { Task: defineTask({ schedule: { every: "1d", charging: true }, run: () => {} }) },
      },
      fake.native,
    );
    expect(fake.scheduled).toEqual([
      ["sync", { intervalSeconds: 900, network: "unmetered", charging: false }],
      ["nightly", { intervalSeconds: 86400, network: "none", charging: true }],
    ]);
  });

  test("warns about a task file without a Task export, and one setup has not listed", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fake = fakeTasks(false);
    registerTasks({ empty: {}, sync: { Task: defineTask({ schedule: { every: "1h" }, run: () => {} }) } }, fake.native);
    expect(warn.mock.calls.map(String).join("\n")).toMatch(/empty.*Task/);
    expect(warn.mock.calls.map(String).join("\n")).toMatch(/flyck setup/);
    warn.mockRestore();
  });

  test("a run for a task that no longer exists cancels its schedule", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fake = fakeTasks();
    registerTasks({}, fake.native);
    fake.start("removed");
    await settle();
    expect(fake.cancelled).toEqual(["removed"]);
    warn.mockRestore();
  });
});

describe("finishInBackground", () => {
  test("keeps the app running until the work settles, and returns its value", async () => {
    const fake = fakeTasks();
    const finish = createFinishInBackground(fake.native);
    await expect(finish(async () => 42)).resolves.toBe(42);
    expect(fake.ended).toEqual(["token-1"]);
  });

  test("ends the extra time when the work fails too", async () => {
    const fake = fakeTasks();
    const finish = createFinishInBackground(fake.native);
    await expect(finish(async () => Promise.reject(new Error("nope")))).rejects.toThrow("nope");
    expect(fake.ended).toEqual(["token-1"]);
  });

  test("aborts the signal when the OS ends the extra time", async () => {
    const fake = fakeTasks();
    const finish = createFinishInBackground(fake.native);
    let signal: AbortSignal | undefined;
    const work = finish((s) => ((signal = s), new Promise<void>(() => {})));
    fake.expire();
    expect(signal?.aborted).toBe(true);
    void work;
  });

  test("work that settles after its expiry still ends its token, once", async () => {
    const fake = fakeTasks();
    const finish = createFinishInBackground(fake.native);
    const work = finish(
      (signal) =>
        new Promise<string>((resolve) =>
          signal.addEventListener("abort", () => resolve((signal.reason as Error).message)),
        ),
    );
    fake.expire();
    await expect(work).resolves.toBe("The background time ran out.");
    expect(fake.ended).toEqual(["token-1"]);
  });

  test("without the native module the work simply runs", async () => {
    await expect(createFinishInBackground(undefined)(async () => "done")).resolves.toBe("done");
  });
});

describe("transfers", () => {
  function fakeTransfers() {
    const started: unknown[] = [];
    const acknowledged: string[] = [];
    let listener: (result: TransferResult) => void = () => {};
    const native: NativeTransfers = {
      start: (request) => void started.push(request),
      cancel: () => {},
      setListener: (next) => void (listener = next),
      acknowledge: (id) => void acknowledged.push(id),
    };
    return { native, started, acknowledged, deliver: (result: TransferResult) => listener(result) };
  }

  test("delivers and acknowledges results even when the first listener throws", () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = fakeTransfers();
    const transfers = createTransfers(fake.native);
    transfers.onComplete(() => {
      throw new Error("listener");
    });
    const seen: string[] = [];
    transfers.onComplete((result) => seen.push(result.id));
    fake.deliver({ id: "a", kind: "download", ok: true, status: 200, file: "/tmp/a" });
    expect(seen).toEqual(["a"]);
    expect(fake.acknowledged).toEqual(["a"]);
    warn.mockRestore();
  });

  test("replays every early result and returns unsubscribe when a listener throws", () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = fakeTransfers();
    const transfers = createTransfers(fake.native);
    for (const id of ["a", "b"]) fake.deliver({ id, kind: "download", ok: true, status: 200, file: "/tmp/a" });
    const seen: string[] = [];
    const stop = transfers.onComplete((result) => {
      seen.push(result.id);
      throw new Error("listener");
    });
    expect(seen).toEqual(["a", "b"]);
    expect(fake.acknowledged).toEqual(["a", "b"]);
    stop();
    fake.deliver({ id: "c", kind: "download", ok: true, status: 200, file: "/tmp/c" });
    expect(seen).toEqual(["a", "b"]);
    warn.mockRestore();
  });

  test("starts a download with its headers, and a POST upload by default", () => {
    const fake = fakeTransfers();
    const transfers = createTransfers(fake.native);
    transfers.download({ id: "a", url: "https://example.com/a.zip", file: "/tmp/a.zip", headers: { Auth: "x" } });
    transfers.upload({ id: "b", url: "https://example.com/up", file: "/tmp/b.bin" });
    expect(fake.started).toEqual([
      {
        id: "a",
        kind: "download",
        url: "https://example.com/a.zip",
        file: "/tmp/a.zip",
        method: "GET",
        headerNames: ["Auth"],
        headerValues: ["x"],
      },
      {
        id: "b",
        kind: "upload",
        url: "https://example.com/up",
        file: "/tmp/b.bin",
        method: "POST",
        headerNames: [],
        headerValues: [],
      },
    ]);
  });

  test("rejects a URL that is not http or https", () => {
    const transfers = createTransfers(fakeTransfers().native);
    expect(() => transfers.download({ id: "a", url: "file:///etc/passwd", file: "/tmp/a" })).toThrow(/https?/);
  });

  test("delivers each result to every onComplete listener until it unsubscribes", () => {
    const fake = fakeTransfers();
    const transfers = createTransfers(fake.native);
    const seen: string[] = [];
    const stop = transfers.onComplete((result) => seen.push(result.id));
    fake.deliver({ id: "a", kind: "download", ok: true, status: 200, file: "/tmp/a" });
    stop();
    fake.deliver({ id: "b", kind: "download", ok: true, status: 200, file: "/tmp/b" });
    expect(seen).toEqual(["a"]);
  });

  test("keeps results that arrive before any listener for the first one", () => {
    const fake = fakeTransfers();
    const transfers = createTransfers(fake.native);
    fake.deliver({ id: "early", kind: "download", ok: true, status: 200, file: "/tmp/e" });
    const seen: string[] = [];
    transfers.onComplete((result) => seen.push(result.id));
    expect(seen).toEqual(["early"]);
  });

  test("acknowledges a result only once an app subscriber received it", () => {
    const fake = fakeTransfers();
    const transfers = createTransfers(fake.native);
    // A headless launch: results arrive, nobody subscribes, nothing is acknowledged.
    fake.deliver({ id: "kept", kind: "download", ok: true, status: 200, file: "/tmp/k" });
    expect(fake.acknowledged).toEqual([]);
    const seen: string[] = [];
    transfers.onComplete((result) => seen.push(result.id));
    expect(fake.acknowledged).toEqual(["kept"]);
    fake.deliver({ id: "live", kind: "download", ok: true, status: 200, file: "/tmp/l" });
    expect(seen).toEqual(["kept", "live"]);
    expect(fake.acknowledged).toEqual(["kept", "live"]);
  });
});
