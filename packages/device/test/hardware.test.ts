import { afterEach, expect, it, vi } from "vite-plus/test";
import { attempt, failure } from "./hardware/evidence";

afterEach(() => {
  vi.useRealTimers();
});

it("distinguishes missing prerequisites, cancellation, and failed observations", () => {
  for (const code of ["permission-denied", "disabled", "configuration", "unsupported", "powered-off", "unavailable"])
    expect(failure(code)).toBe("blocked");
  expect(failure("cancelled")).toBe("cancelled");
  for (const code of ["unexpected-tag", "unexpected-value", "timeout", "io"]) expect(failure(code)).toBe("fail");
});

it("records only the first outcome and releases the attempt on timeout", () => {
  vi.useFakeTimers();
  const cleanup = vi.fn();
  const lines: string[] = [];
  const run = attempt("maps", (line) => lines.push(line), cleanup);
  run.step("google");
  vi.advanceTimersByTime(45000);
  run.step("ready");
  run.finish("ok");
  expect(cleanup).toHaveBeenCalledTimes(1);
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0]!)).toMatchObject({
    probe: "maps",
    steps: ["google"],
    elapsedMs: 45000,
    outcome: "fail",
    code: "timeout",
  });
});

it("clears the deadline on completion", () => {
  vi.useFakeTimers();
  const report = vi.fn();
  const run = attempt("bluetooth", report, () => {});
  run.finish("ok");
  expect(run.running()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
  expect(JSON.parse(report.mock.calls[0]![0])).toMatchObject({ outcome: "pass" });
});
