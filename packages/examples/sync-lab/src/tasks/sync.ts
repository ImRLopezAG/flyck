import { defineTask } from "nitro-router/tasks";
import { logEvent } from "../eventLog";

/** Logged to the console too, so a headless run with no screen shows in the device log. */
const record = (step: string) => {
  console.log(`nitro-router task sync: ${step}`);
  logEvent(`task:sync:${step}`);
};

// The lab's background task: it logs each run, and how it ended, for the harness and device checks.
export const Task = defineTask({
  schedule: { every: "15m", network: "any" },
  async run({ signal }) {
    record("start");
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 1000);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        record("aborted");
        resolve();
      });
    });
    if (!signal.aborted) record("done");
  },
});
