import "@flyck/tasks/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { finishInBackground, transfers, type TransferResult } from "@flyck/tasks";

// Background work on the real native modules. The OS-driven cases (a headless launch with no
// scene or activity, a forced task run, a deadline, a transfer finishing while the app is
// killed) cannot run in-process; they are device scenarios for the orchestrator.

describe("background tasks", () => {
  it("finishInBackground runs the work to completion and returns its value", async () => {
    const value = await finishInBackground(async (signal) => {
      await new Promise<void>((resolve) => setTimeout(resolve, 200));
      return signal.aborted ? "aborted" : "done";
    });
    expect(value).toBe("done");
  });
});

describe("background transfers", () => {
  it("refuses a URL that is not http or https", () => {
    expect(() => transfers.download({ id: "bad", url: "file:///etc/hosts", file: "/tmp/hosts" })).toThrow();
  });

  it("downloads into the file and reports the result to onComplete", async () => {
    const results: TransferResult[] = [];
    const stop = transfers.onComplete((result) => results.push(result));
    transfers.download({ id: "harness-download", url: "https://example.com/", file: "harness/example.html" });
    await waitFor(() => expect(results.some((result) => result.id === "harness-download")).toBe(true), {
      timeout: 30000,
    });
    stop();
    const result = results.find((entry) => entry.id === "harness-download")!;
    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    // The run's default 5 s test timeout would fail the test long before the 30 s wait for the download.
  }, 40000);
});
