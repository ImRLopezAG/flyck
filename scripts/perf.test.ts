import { collect } from "./collect-physical";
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

const fixture = (name: string) => readRuns(`${import.meta.dirname}/fixtures/physical/${name}.jsonl`);

test("historical simulator reports and legacy fixtures cannot establish physical provenance", () => {
  const old = readRuns(`${import.meta.dirname}/../docs/research/list-benchmark-v8-binds.jsonl`);
  expect(() => compare(old, old, true)).toThrow(/physical release/);
  expect(() => compare(runs(), runs(), true)).toThrow(/physical release/);
  expect(compare(runs(), readRuns(`${import.meta.dirname}/perf-candidate.jsonl`)).status).toBe("passed");
});

test("physical releases reject noise on either side and incompatible evidence", () => {
  const a = fixture("base");
  expect(compare(a, fixture("next")).status).toBe("passed");
  expect(compare(a, fixture("regression")).status).toBe("failed");
  expect(() => compare(a, fixture("noisy"))).toThrow(/candidate.*noisy/);
  expect(() => compare(fixture("noisy"), a)).toThrow(/baseline.*noisy/);
  expect(() => compare(a, fixture("different-os"))).toThrow(/matching/);
  expect(() => compare(a, a)).toThrow(/distinct release/);
  for (const change of [{ refreshHz: 90 }, { debuggable: true }, { softwareRendering: true }, { buildMode: "debug" }]) {
    const b = fixture("next");
    Object.assign(b[0]!.environment, change);
    expect(() => compare(a, b)).toThrow(/physical release/);
  }
  for (const field of ["workload", "device", "renderer", "refreshHz"]) {
    const b = fixture("next");
    for (const row of b) {
      if (field === "workload") row.physical!.workload = "other";
      if (field === "device") row.device = "lab-B";
      if (field === "renderer") row.environment.renderer = "other";
      if (field === "refreshHz") row.environment.refreshHz = 120;
    }
    expect(() => compare(a, b)).toThrow(/matching/);
  }
});

test("separate refresh cohorts can share a release report", () => {
  const both = (name: string) => {
    const fast = fixture(name);
    for (const row of fast) row.environment.refreshHz = 120;
    return [...fixture(name), ...fast];
  };
  expect(compare(both("base"), both("next")).results.map((r) => r.environment.refreshHz)).toEqual([60, 120]);
});

test("import device clock timestamps and only complete native windows", () => {
  const base = fixture("base")[0]!;
  const capture = { ...base, physical: base.physical!, launchEpochMs: 1000, log: "run.log" };
  const result =
    'BENCH_RESULT {"platform":"ios","list":"flyck","scenario":"scroll","run":1,"startedAt":1050,"durationMs":4950,"metrics":{"firstRowsEpochMs":1100,"scenarioMs":4000}}';
  const log =
    [2000, 3000, 4000, 5000, 6000]
      .map((t) => `BENCH_NATIVE epochMs=${t} frames=60 janky=0 dropped=0 longestMs=17 seconds=1 blankFrames=1`)
      .join("\n") +
    "\n" +
    result;
  expect(collect(capture, log).metrics).toMatchObject({ coldStartMs: 100, uiFpsAvg: 60, nativeBlankFrames: 4 });
  expect(collect(capture, log.replaceAll("seconds=1", "seconds=1,000")).metrics.uiFpsAvg).toBe(60);
  expect(() => collect(capture, log.replaceAll("frames=60", "frames=120"))).toThrow(/refresh/);
  expect(() => collect(capture, log.split("\n").slice(0, 3).concat(result).join("\n"))).toThrow(/coverage/);
  expect(() => collect(capture, result)).toThrow(/coverage/);
  expect(() => collect(capture, log + "\n" + result)).toThrow(/one complete/);
});
