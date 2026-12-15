export type Probe = "bluetooth" | "nfc" | "maps";
export type Outcome = "pass" | "fail" | "blocked" | "cancelled";

const blocked = new Set([
  "unsupported",
  "disabled",
  "permission-denied",
  "powered-off",
  "configuration",
  "unavailable",
]);

export function failure(code: string): Outcome {
  if (code === "cancelled") return "cancelled";
  return blocked.has(code) ? "blocked" : "fail";
}

// One deadline per attempt. Late native callbacks must never change a terminal result.
export function attempt(probe: Probe, report: (line: string) => void, cleanup: () => void) {
  const started = Date.now();
  let active = true;
  const steps: string[] = [];
  function step(name: string) {
    if (active) steps.push(name);
  }
  function finish(code: string) {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    cleanup();
    report(
      JSON.stringify({
        probe,
        started: new Date(started).toISOString(),
        elapsedMs: Date.now() - started,
        steps,
        outcome: code === "ok" ? "pass" : failure(code),
        code,
      }),
    );
  }
  const timer = setTimeout(() => finish("timeout"), 45000);
  return { probe, step, finish, running: () => active };
}
