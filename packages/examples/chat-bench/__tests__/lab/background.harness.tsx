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

  it("finishInBackground keeps concurrent finishes independent and ends a failed one", async () => {
    const signals: AbortSignal[] = [];
    const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    const succeed = (name: string, ms: number) =>
      finishInBackground(async (signal) => {
        signals.push(signal);
        await delay(ms);
        return name;
      });
    const results = await Promise.allSettled([
      succeed("first", 150),
      finishInBackground(async (signal) => {
        signals.push(signal);
        await delay(50);
        throw new Error("failed");
      }),
      succeed("third", 300),
    ]);
    expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect(results[0]).toMatchObject({ value: "first" });
    expect(results[2]).toMatchObject({ value: "third" });
    // A failed finish ends its own token only; the others keep running, unaborted.
    expect(signals.map((signal) => signal.aborted)).toEqual([false, false, false]);
  });

  it("finishInBackground starts new work after earlier finishes ended", async () => {
    for (let round = 0; round < 3; round += 1) {
      const value = await finishInBackground(async (signal) => {
        await new Promise<void>((resolve) => setTimeout(resolve, 20));
        return signal.aborted ? "aborted" : round;
      });
      expect(value).toBe(round);
    }
  });
});

// Native keeps a result until a subscriber receives it, across launches, so a run that ended
// mid-transfer hands its result to the next one. Each run's ids are its own.
const run = Date.now().toString(36);

describe("background transfers", () => {
  it("refuses a URL that is not http or https", () => {
    expect(() => transfers.download({ id: "bad", url: "file:///etc/hosts", file: "/tmp/hosts" })).toThrow();
  });

  it("downloads into the file and reports the result to onComplete", async () => {
    const results: TransferResult[] = [];
    const stop = transfers.onComplete((result) => results.push(result));
    transfers.download({ id: `harness-download-${run}`, url: "https://example.com/", file: "harness/example.html" });
    await waitFor(() => expect(results.some((result) => result.id === `harness-download-${run}`)).toBe(true), {
      timeout: 30000,
    });
    stop();
    const result = results.find((entry) => entry.id === `harness-download-${run}`)!;
    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    // The run's default 5 s test timeout would fail the test long before the 30 s wait for the download.
  }, 40000);

  it("restarting a transfer with the same id reports only the new run", async () => {
    const results: TransferResult[] = [];
    const stop = transfers.onComplete((result) => {
      if (result.id === `harness-restart-${run}`) results.push(result);
    });
    transfers.download({ id: `harness-restart-${run}`, url: "https://example.com/", file: "harness/restart-1.html" });
    transfers.download({ id: `harness-restart-${run}`, url: "https://example.com/", file: "harness/restart-2.html" });
    await waitFor(() => expect(results.length).toBeGreaterThan(0), { timeout: 30000 });
    // Give a spurious cancellation of the first run time to arrive.
    await new Promise<void>((resolve) => setTimeout(resolve, 1500));
    stop();
    expect(results.length).toBe(1);
    expect(results[0]!.ok).toBe(true);
    expect(results[0]!.file).toBe("harness/restart-2.html");
  }, 40000);
});
