import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

interface Host {
  onPush: (pushId: string, data: string) => void;
  onExpire: (pushId: string) => void;
}

const native = {
  host: undefined as Host | undefined,
  completed: [] as [string, boolean][],
  setSilentHandler(onPush: Host["onPush"], onExpire: Host["onExpire"]) {
    native.host = { onPush, onExpire };
  },
  completeSilent: (pushId: string, success: boolean) => native.completed.push([pushId, success]),
};

// Unit tests run without Nitro's native runtime.
vi.mock("./native", () => ({ nativeNotifications: () => native }));
const load = async () => (await import("./silent")).onSilentPush;

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  native.host = undefined;
  native.completed = [];
  vi.resetModules();
});

describe("onSilentPush", () => {
  it("runs the handler once per push with the payload's data and completes the push as successful", async () => {
    const onSilentPush = await load();
    const seen: unknown[] = [];
    onSilentPush(({ data }) => {
      seen.push(data);
    });
    native.host!.onPush("p1", JSON.stringify({ kind: "sync", n: 2 }));
    await settle();
    expect(seen).toEqual([{ kind: "sync", n: 2 }]);
    expect(native.completed).toEqual([["p1", true]]);
  });

  it("waits for an async handler before completing", async () => {
    const onSilentPush = await load();
    let release!: () => void;
    onSilentPush(() => new Promise<void>((resolve) => (release = resolve)));
    native.host!.onPush("p1", "{}");
    await settle();
    expect(native.completed).toEqual([]);
    release();
    await settle();
    expect(native.completed).toEqual([["p1", true]]);
  });

  it("completes a push as failed when a handler throws, and still runs the others", async () => {
    const onSilentPush = await load();
    const calls: string[] = [];
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    onSilentPush(() => {
      calls.push("a");
      throw new Error("boom");
    });
    onSilentPush(() => {
      calls.push("b");
    });
    native.host!.onPush("p1", "{}");
    await settle();
    expect(calls).toEqual(["a", "b"]);
    expect(native.completed).toEqual([["p1", false]]);
    error.mockRestore();
  });

  it("aborts the handler's signal when the OS deadline arrives, without completing twice", async () => {
    const onSilentPush = await load();
    let signal!: AbortSignal;
    onSilentPush((push) => {
      signal = push.signal;
      return new Promise<void>(() => undefined);
    });
    native.host!.onPush("p1", "{}");
    await settle();
    native.host!.onExpire("p1");
    expect(signal.aborted).toBe(true);
    expect(native.completed).toEqual([]);
  });

  it("treats data that is not a JSON object as empty", async () => {
    const onSilentPush = await load();
    const seen: unknown[] = [];
    onSilentPush(({ data }) => {
      seen.push(data);
    });
    native.host!.onPush("p1", "[1]");
    native.host!.onPush("p2", "not json");
    await settle();
    expect(seen).toEqual([{}, {}]);
  });

  it("stops calling a handler after its returned function runs, and completes pushes with none left", async () => {
    const onSilentPush = await load();
    const calls: number[] = [];
    const stop = onSilentPush(() => {
      calls.push(1);
    });
    stop();
    native.host!.onPush("p1", "{}");
    await settle();
    expect(calls).toEqual([]);
    expect(native.completed).toEqual([["p1", true]]);
  });
});
