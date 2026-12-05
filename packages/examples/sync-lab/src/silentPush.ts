import { onSilentPush } from "nitro-router/notifications";
import { logEvent } from "./eventLog";

/** Logged to the console too, so a background run with no screen shows in the device log. */
const record = (step: string, detail = "") => {
  console.log(`nitro-router silent push: ${step} ${detail}`.trim());
  logEvent(`silent:${step}${detail === "" ? "" : ` ${detail}`}`);
};

// The lab's silent push handler. It runs where the bundle evaluates, so a push that starts the app
// in the background finds it. It logs each push's `n` and how it ended, for the harness and device checks.
onSilentPush(async ({ data, signal }) => {
  const n = typeof data.n === "number" || typeof data.n === "string" ? String(data.n) : "?";
  record("start", n);
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 500);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      record("aborted");
      resolve();
    });
  });
  if (!signal.aborted) record("done", n);
});
