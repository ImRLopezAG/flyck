import { describe, expect, it, vi } from "vite-plus/test";
import { Lifetime } from "./lifetime";
import { createReadPool, type SafeRead } from "./reads";

function deferred() {
  let resolve!: (value: number) => void;
  const promise = new Promise<number>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}

const request: SafeRead = { method: "GET", url: "/me", authScope: {}, headers: { authorization: "a", accept: "json" } };

describe("scoped reads", () => {
  it("shares only equivalent reads and detaches subscribers independently", async () => {
    const gate = deferred();
    const load = vi.fn<(request: SafeRead, signal: AbortSignal) => Promise<number>>(() => gate.promise);
    const pool = createReadPool(load);
    const one = new AbortController();
    const first = pool.read(request, one.signal);
    const second = pool.read({ ...request, headers: { accept: "json", authorization: "a" } });
    const others = [
      pool.read({ ...request, authScope: {} }),
      pool.read({ ...request, method: "HEAD" }),
      pool.read({ ...request, headers: { authorization: "b", accept: "json" } }),
      pool.read({ ...request, url: "/other" }),
    ];
    expect(load).toHaveBeenCalledTimes(5);
    one.abort();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    expect(load.mock.calls[0]![1].aborted).toBe(false);
    gate.resolve(42);
    expect(await Promise.all([second, ...others])).toEqual([42, 42, 42, 42, 42]);
    expect(pool.pending).toBe(0);
  });

  it("rejects writes and pre-aborted reads, retires the last lease, and ignores late results", async () => {
    const gate = deferred();
    const load = vi.fn<(request: SafeRead, signal: AbortSignal) => Promise<number>>(() => gate.promise);
    const pool = createReadPool(load);
    const controller = new AbortController();
    const result = pool.read(request, controller.signal);
    controller.abort();
    await expect(result).rejects.toThrow();
    expect(load.mock.calls[0]![1].aborted).toBe(true);
    await expect(pool.read(request, controller.signal)).rejects.toThrow();
    await expect(pool.read({ ...request, method: "POST" } as never)).rejects.toThrow();
    await expect(pool.read({ ...request, body: "" } as never)).rejects.toThrow();
    await expect(pool.read({ ...request, headers: new Map() } as never)).rejects.toThrow();
    await expect(pool.read({ ...request, authScope: undefined } as never)).rejects.toThrow();
    expect(load).toHaveBeenCalledTimes(1);
    const next = pool.read(request);
    pool.dispose();
    gate.resolve(1);
    await expect(next).rejects.toThrow();
    expect(load.mock.calls[1]![1].aborted).toBe(true);
    await expect(pool.read(request)).rejects.toThrow();
    expect(pool.pending).toBe(0);
  });

  it("rejects ambiguous credentials before starting a transport", async () => {
    const load = vi.fn(async () => 1);
    const pool = createReadPool(load);
    await expect(pool.read({ ...request, headers: { Authorization: "a", authorization: "b" } })).rejects.toThrow();
    expect(load).not.toHaveBeenCalled();
  });

  it("retries after a synchronous transport failure", async () => {
    const pool = createReadPool(
      vi
        .fn()
        .mockImplementationOnce(() => {
          throw Error("offline");
        })
        .mockResolvedValue(1),
    );
    await expect(pool.read(request)).rejects.toThrow("offline");
    expect(await pool.read(request)).toBe(1);
  });
});

it("reports outstanding resources and drains all of them even if cleanup throws", () => {
  vi.useFakeTimers();
  try {
    const scope = new Lifetime();
    const callback = vi.fn();
    scope.timeout(callback, 10);
    scope.listen(() => () => {
      throw Error("listener failed");
    });
    const cancel = vi.fn();
    scope.own(cancel);
    expect(scope.snapshot()).toEqual({ timer: 1, listener: 1, work: 1 });
    expect(() => scope.dispose()).toThrow();
    vi.runAllTimers();
    expect(callback).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(scope.dispose()).toEqual({ timer: 0, listener: 0, work: 0 });
  } finally {
    vi.useRealTimers();
  }
});
