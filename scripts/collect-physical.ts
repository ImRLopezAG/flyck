// Import one isolated device log per cold launch. All timestamps use the device wall clock.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { physicalRelease, type Row } from "./perf";

type Capture = Required<Pick<Row, "physical" | "environment" | "device">> & { launchEpochMs: number; log: string };

export function collect(capture: Capture, log: string): Row {
  const results = [...log.matchAll(/BENCH_RESULT (\{.*\})/g)];
  if (results.length !== 1) throw new Error("Need one complete BENCH_RESULT per launch.");
  const { list, scenario, platform, run, metrics, startedAt, durationMs } = JSON.parse(results[0]![1]!);
  const { physical, environment, device, launchEpochMs } = capture;
  const row: Row = { list, scenario, platform, run, metrics, physical, environment, device };
  physicalRelease(row);
  const end = startedAt + durationMs;
  if (
    ![launchEpochMs, startedAt, durationMs, metrics?.firstRowsEpochMs].every((v) => Number.isFinite(v) && v > 0) ||
    startedAt < launchEpochMs ||
    metrics.firstRowsEpochMs < launchEpochMs ||
    metrics.firstRowsEpochMs > end ||
    !["ios", "android"].includes(platform) ||
    !Number.isSafeInteger(run) ||
    run < 1
  )
    throw new Error("Invalid run or device-clock launch/result timestamps.");
  metrics.coldStartMs = metrics.firstRowsEpochMs - launchEpochMs;
  delete metrics.firstRowsEpochMs;
  if (scenario === "cold") return row;

  const start = end - metrics.scenarioMs;
  if (!Number.isFinite(metrics.scenarioMs) || start < startedAt || start >= end)
    throw new Error("Missing or invalid scenario duration.");
  let seconds = 0,
    frames = 0,
    blanks = 0,
    last = start;
  for (const match of log.matchAll(
    /BENCH_NATIVE epochMs=(\d+) frames=(\d+) .*?seconds=(\d+(?:[.,]\d+)?) blankFrames=(\d+)/g,
  )) {
    const epoch = Number(match[1]);
    const count = Number(match[2]);
    const span = Number(match[3]!.replace(",", "."));
    const blank = Number(match[4]);
    if (epoch > end + 50 || epoch - span * 1000 < start - 50) continue;
    if (!(span > 0) || epoch - span * 1000 < last - 50 || (seconds > 0 && epoch - span * 1000 > last + 50))
      throw new Error("Duplicate or invalid native frame window.");
    if (!seconds && epoch - span * 1000 > start + 1050) throw new Error("Missing initial native frame coverage.");
    // The probe rounds elapsed seconds to three decimals. Allow one frame at the boundary.
    if (count > environment.refreshHz * span + 1) throw new Error("Frame count exceeds the declared refresh rate.");
    last = epoch;
    seconds += span;
    frames += count;
    blanks += blank;
  }
  // Exclude partial windows at both edges, allowing up to one second each.
  if (!seconds || end - last > 1050 || seconds * 1000 < metrics.scenarioMs - 2100)
    throw new Error("Missing native frame coverage. Capture the full BENCH_NATIVE stream.");
  metrics.uiFpsAvg = frames / seconds;
  metrics.nativeBlankFrames = blanks;
  return row;
}

if (import.meta.main) {
  try {
    const file = process.argv[2];
    if (!file) throw new Error("Usage: bun scripts/collect-physical.ts captures.json");
    const captures: Capture[] = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(captures) || !captures.length) throw new Error("Expected a nonempty capture array.");
    const rows = captures.map((capture) => {
      const log = readFileSync(resolve(dirname(file), capture.log), "utf8");
      return JSON.stringify(collect(capture, log));
    });
    console.log(rows.join("\n"));
  } catch (error) {
    console.error(String(error));
    process.exitCode = 2;
  }
}
