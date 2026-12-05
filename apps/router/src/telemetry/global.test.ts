import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { observeGlobalErrors } from "./global";
afterEach(() => vi.unstubAllGlobals());
describe("global telemetry errors", () => {
  it("observes host errors and Hermes rejections without swallowing the previous handler", () => {
    const reported: unknown[] = [];
    const previous = vi.fn();
    let handler: (error: unknown, fatal?: boolean) => void = previous;
    let rejection!: (id: number, error: unknown) => void;
    vi.stubGlobal("ErrorUtils", {
      getGlobalHandler: () => handler,
      setGlobalHandler: (next: typeof handler) => {
        handler = next;
      },
    });
    vi.stubGlobal("HermesInternal", {
      enablePromiseRejectionTracker: (options: { onUnhandled: typeof rejection }) => {
        rejection = options.onUnhandled;
      },
    });
    observeGlobalErrors((error, source) => reported.push([error, source]));
    const error = new Error("uncaught");
    handler(error, true);
    rejection(1, "rejected");
    expect(previous).toHaveBeenCalledWith(error, true);
    expect(reported).toEqual([
      [error, "global"],
      ["rejected", "unhandledRejection"],
    ]);
  });
});

it("observes native-dispatched errors through Nitro without replacing native reporting", async () => {
  const { observeNativeErrors } = await import("./nativeErrors");
  let notify!: (source: string, message: string) => void;
  const remove = vi.fn();
  const stop = observeNativeErrors(
    (error, source) => {
      expect(source).toBe("native.timer");
      expect((error as Error).message).toBe("timer failed");
    },
    {
      addGlobalErrorObserver(callback) {
        notify = callback;
        return 7;
      },
      removeGlobalErrorObserver: remove,
    },
  );
  notify("3", "timer failed");
  stop();
  expect(remove).toHaveBeenCalledWith(7);
});

it("does not report a failing telemetry sink back into the native error dispatcher", async () => {
  const { observeNativeErrors } = await import("./nativeErrors");
  let notify!: (source: string, message: string) => void;
  const stop = observeNativeErrors(
    () => {
      throw new Error("storage unavailable");
    },
    {
      addGlobalErrorObserver(callback) {
        notify = callback;
        return 1;
      },
      removeGlobalErrorObserver() {},
    },
  );
  try {
    expect(() => notify("3", "original error")).not.toThrow();
  } finally {
    stop();
  }
});
