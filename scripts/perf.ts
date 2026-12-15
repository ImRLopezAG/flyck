// Compare two fresh run-list-bench JSONL files (--lists flyck --scenarios scroll --runs 3).
// Controlled fixtures additionally supply metrics.redundantRenders. Exit 2 means incomparable.
import { readFileSync } from "node:fs";

export interface Row {
  physical?: { deviceKind: "physical"; osVersion: string; workload: string; release: string };
  list: string;
  platform: string;
  device: string;
  scenario: string;
  run: number;
  environment: {
    renderer: string;
    refreshHz: number;
    buildMode: string;
    debuggable?: boolean;
    softwareRendering?: boolean;
    cores?: number;
  };
  metrics: Record<string, number>;
}

export function readRuns(file: string): Row[] {
  return readFileSync(file === "-" ? 0 : file, "utf8")
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line, i) => {
      try {
        return JSON.parse(line) as Row;
      } catch {
        throw new Error(`${file} line ${i + 1}: expected a benchmark JSON object`);
      }
    });
}

export function physicalRelease(row: Row) {
  const p = row?.physical;
  const e = row?.environment;
  if (
    p?.deviceKind !== "physical" ||
    ![p.osVersion, p.workload, p.release, row.device, row.list, row.scenario, e?.renderer].every(
      (s) => typeof s === "string" && s === s.trim() && s && !/^(unknown|n\/a|fixture)$/i.test(s.trim()),
    ) ||
    e?.buildMode !== "release" ||
    e.debuggable !== false ||
    e.softwareRendering !== false ||
    /swiftshader|lavapipe|llvmpipe/i.test(e.renderer) ||
    /^(emulator-|simulator)/i.test(row.device) ||
    ![60, 120].includes(e.refreshHz)
  )
    throw new Error(
      "Require physical release evidence with device, OS version, workload, release ID, hardware renderer, non-debuggable build and 60 or 120 Hz.",
    );
  return p.release;
}

function group(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  if (!rows.length) throw new Error("Empty report. Collect at least three runs.");
  for (const row of rows) {
    const e = row?.environment;
    if (
      !e ||
      ![row.device, row.list, row.scenario, e.renderer].every(
        (v) => typeof v === "string" && v.trim() && v.toLowerCase() !== "unknown",
      ) ||
      !["ios", "android"].includes(row.platform) ||
      !["debug", "release"].includes(e.buildMode) ||
      !Number.isFinite(e.refreshHz) ||
      e.refreshHz <= 0
    )
      throw new Error(
        "Record device, platform, list, scenario, renderer, refreshHz and buildMode (debug or release) for every run.",
      );
    const key = JSON.stringify([
      row.platform,
      row.device,
      row.list,
      row.scenario,
      e.renderer,
      e.refreshHz,
      e.buildMode,
      e.softwareRendering,
      e.cores,
      ...(row.physical ? [row.physical.osVersion, row.physical.workload] : []),
    ]);
    const runs = groups.get(key) ?? [];
    if (!Number.isSafeInteger(row.run) || row.run < 1 || runs.some((r) => r.run === row.run) || !row.metrics)
      throw new Error(
        `${key}: use distinct positive run numbers and include metrics. Start with a fresh output directory.`,
      );
    runs.push(row);
    groups.set(key, runs);
  }
  return groups;
}

function median(values: number[]) {
  values.sort((a, b) => a - b);
  const m = Math.floor(values.length / 2);
  return values.length % 2 ? values[m]! : (values[m - 1]! + values[m]!) / 2;
}

export function compare(base: Row[], next: Row[], physical = false) {
  physical ||= [...base, ...next].some((row) => row?.physical !== undefined);
  const releases = physical
    ? [base, next].map((rows) => {
        const ids = new Set(rows.map(physicalRelease));
        if (ids.size !== 1) throw new Error("Require exactly one physical release per report.");
        return [...ids][0]!;
      })
    : undefined;
  if (releases && releases[0] === releases[1]) throw new Error("Require distinct release IDs.");
  const before = group(base),
    after = group(next);
  const results = [];
  const budgetFailures: string[] = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(key),
      b = after.get(key);
    if (!a || !b || a.length < 3 || b.length < 3)
      throw new Error(
        `${key}: need at least three matching runs per report. Found ${a?.length ?? 0} baseline and ${b?.length ?? 0} candidate.`,
      );
    const rows = [...a, ...b];
    const first = a[0]!;
    const keys = new Set(rows.flatMap((r) => Object.keys(r.metrics)));
    const metrics = new Set(["coldStartMs"]);
    for (const name of [
      "uiFpsAvg",
      "uiFpsMin",
      "memoryMb",
      "cpuPercent",
      "p95FrameMs",
      "firstRowsShownMs",
      "nativeBlankFrames",
      "redundantRenders",
    ])
      if (keys.has(name)) metrics.add(name);
    if (first.scenario !== "cold") {
      metrics.add("nativeBlankFrames");
      metrics.add("uiFpsAvg");
    }
    if (first.list === "flyck" && first.scenario === "scroll") {
      for (const type of ["text", "photo"]) metrics.add(`bind_${type}_updatedP95Ms`);
    }
    // Cold launches and short workloads can create rows without recycling enough for a p95.
    for (const name of keys) {
      if (!/^bind_.+_updated(P95Ms|Count)$/.test(name)) continue;
      const count = name.replace(/P95Ms$/, "Count");
      if (first.scenario === "scroll" || rows.some((row) => (row.metrics[count] ?? 0) > 100))
        metrics.add(name.replace(/Count$/, "P95Ms"));
    }
    for (const metric of metrics) {
      const bind = metric.startsWith("bind_");
      const counts: number[] = [];
      const values = rows.map((r, i) => {
        const label = `${key} ${i < a.length ? "baseline" : "candidate"} #${r.run} ${metric}`;
        const value = r.metrics[metric]!;
        if (!Number.isFinite(value) || value < 0) throw new Error(`${label}: missing or invalid measurement`);
        if (bind) {
          const count = r.metrics[metric.replace(/P95Ms$/, "Count")]!;
          if (!Number.isSafeInteger(count) || count <= 100)
            throw new Error(`${label}: collect over 100 updated binds per run`);
          counts.push(count);
        }
        if (i >= a.length) {
          if (bind && value >= 1000 / r.environment.refreshHz)
            budgetFailures.push(`${label}: ${value} ms must be below ${1000 / r.environment.refreshHz} ms`);
          if ((metric === "nativeBlankFrames" || metric === "redundantRenders") && value !== 0)
            budgetFailures.push(`${label}: expected zero, saw ${value}`);
        }
        return value;
      });
      const baseline = values.slice(0, a.length);
      const reference = median(baseline),
        candidate = median(values.slice(a.length));
      const mad = median(baseline.map((v) => Math.abs(v - reference)));
      if (physical && metric !== "nativeBlankFrames" && metric !== "redundantRenders") {
        for (const [side, samples, center] of [
          ["baseline", baseline, reference],
          ["candidate", values.slice(a.length), candidate],
        ] as const) {
          if (samples.some((v) => Math.abs(v - center) > center * 0.1))
            throw new Error(`${key} ${side} ${metric}: noisy runs exceed 10% deviation from median. Recollect.`);
        }
      }
      const higher = metric.startsWith("uiFps");
      const loss = higher ? reference - candidate : candidate - reference;
      const threshold = Math.max(reference * 0.05, 2 * mad);
      const regression = loss > threshold + Number.EPSILON * Math.max(reference, candidate);
      results.push({
        ...(first.physical ? { osVersion: first.physical.osVersion, workload: first.physical.workload } : {}),
        platform: first.platform,
        list: first.list,
        device: first.device,
        scenario: first.scenario,
        environment: {
          renderer: first.environment.renderer,
          refreshHz: first.environment.refreshHz,
          buildMode: first.environment.buildMode,
          softwareRendering: first.environment.softwareRendering,
          cores: first.environment.cores,
        },
        metric,
        direction: higher ? "higher" : "lower",
        reference,
        candidate,
        mad,
        threshold,
        regression,
        baselineRuns: a.length,
        candidateRuns: b.length,
        ...(bind ? { baselineSamples: counts.slice(0, a.length), candidateSamples: counts.slice(a.length) } : {}),
      });
    }
  }
  return {
    ...(releases ? { baselineRelease: releases[0], candidateRelease: releases[1] } : {}),
    status: budgetFailures.length || results.some((r) => r.regression) ? "failed" : "passed",
    budgetFailures,
    results,
  };
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const physical = args[0] === "--physical";
    if (physical) args.shift();
    if (args.length !== 2) throw new Error("Usage: bun scripts/perf.ts [--physical] baseline.jsonl candidate.jsonl");
    const result = compare(readRuns(args[0]!), readRuns(args[1]!), physical);
    console.log(JSON.stringify(result));
    process.exitCode = result.status === "passed" ? 0 : 1;
  } catch (error) {
    console.log(JSON.stringify({ status: "incomparable", error: String(error) }));
    process.exitCode = 2;
  }
}
