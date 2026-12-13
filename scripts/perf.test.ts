import { spawnSync } from "node:child_process";
import { expect, test } from "vite-plus/test";
import { compare, readRuns } from "./perf";
const runs = () => readRuns(`${import.meta.dirname}/perf-baseline.jsonl`);
test("strict boundaries, direction, and baseline noise", () => {
  const a = runs(),
    b = runs();
  for (const row of b) Object.assign(row.metrics, { coldStartMs: 105, uiFpsAvg: 95 });
  expect(compare(a, b).status).toBe("passed");
  for (const row of b) row.metrics.uiFpsAvg = 94.99;
  expect(
    compare(a, b)
      .results.filter((r) => r.regression)
      .map((r) => r.metric),
  ).toEqual(["uiFpsAvg"]);
  for (const row of a) row.metrics.coldStartMs = 80 + 10 * row.run;
  for (const row of b) Object.assign(row.metrics, { coldStartMs: 120, uiFpsAvg: 110 });
  expect(compare(a, b).status).toBe("passed");
  for (const row of b) row.metrics.coldStartMs = 120.01;
  expect(compare(a, b).status).toBe("failed");
});
test("absolute budgets catch a single bad run even with unchanged medians", () => {
  const b = runs();
  Object.assign(b[0]!.metrics, { bind_text_updatedP95Ms: 1000 / 120, nativeBlankFrames: 1, redundantRenders: 1 });
  expect(compare(runs(), b).budgetFailures).toHaveLength(3);
});
test("reject missing, duplicate, insufficient or incomparable samples", () => {
  const b = runs();
  expect(() => compare(runs(), b.slice(1))).toThrow(/three/);
  expect(() => compare(runs(), [...b, b[0]!])).toThrow(/distinct/);
  b[0]!.metrics.bind_text_updatedCount = 100;
  expect(() => compare(runs(), b)).toThrow(/100/);
  b[0]!.metrics.bind_text_updatedCount = 101;
  delete b[0]!.metrics.bind_photo_updatedP95Ms;
  expect(() => compare(runs(), b)).toThrow(/missing/);
  for (const row of b) row.environment.renderer = "SwiftShader";
  expect(() => compare(runs(), b)).toThrow(/matching/);
});

test("CLI returns distinct JSON statuses for regression and incomparable runs", () => {
  const candidate = runs();
  const check = (expected: number, status: string) => {
    const result = spawnSync("bun", ["perf.ts", "perf-baseline.jsonl", "-"], {
      cwd: import.meta.dirname,
      encoding: "utf8",
      input: candidate.map((row) => JSON.stringify(row)).join("\n"),
    });
    expect(result.status).toBe(expected);
    expect(JSON.parse(result.stdout).status).toBe(status);
  };
  for (const row of candidate) row.metrics.coldStartMs = 106;
  check(1, "failed");
  candidate.pop();
  check(2, "incomparable");
});

test("cold launches do not require recycled rows", () => {
  const cold = runs();
  for (const row of cold) {
    row.scenario = "cold";
    row.metrics = { coldStartMs: 100, bind_text_updatedCount: 0 };
  }
  expect(compare(cold, cold).results.map((r) => r.metric)).toEqual(["coldStartMs"]);
});
