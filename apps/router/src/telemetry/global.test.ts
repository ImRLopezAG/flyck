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
