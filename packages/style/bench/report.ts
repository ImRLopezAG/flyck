// Summarises bench/out/*.jsonl: the median of each run's median, and the min–max of those medians.
//   bun bench/report.ts
import { existsSync, readFileSync } from "node:fs";

const OUT = new URL("./out/", import.meta.url).pathname;
const rows = (file: string) =>
  existsSync(OUT + file)
    ? readFileSync(OUT + file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};
const fmt = (values: number[], digits = 1) =>
  `${median(values).toFixed(digits)} (${Math.min(...values).toFixed(digits)}–${Math.max(...values).toFixed(digits)})`;
const group = <T>(list: T[], key: (row: T) => string) => {
  const map = new Map<string, T[]>();
  for (const row of list) map.set(key(row), [...(map.get(key(row)) ?? []), row]);
  return map;
};

{
  for (const [front, runs] of group(rows("build.jsonl"), (row) => `${row.label} ${row.front}`)) {
    const pick = (f: (row: any) => number, digits = 1) => fmt(runs.map(f), digits);
    console.log(`${front} (${runs.length} processes)`);
    console.log(`  cold build ms        ${pick((r) => r.coldMs)}`);
    console.log(`  cold setup ms        ${pick((r) => r.coldSetupMs)}`);
    console.log(
      `  cold sheet builds    ${pick((r) => r.coldSheetBuilds.count, 0)}  ms ${pick((r) => r.coldSheetBuilds.ms)}`,
    );
    console.log(`  warm build ms        ${pick((r) => r.warm.median)}`);
    console.log(`  warm setup ms        ${pick((r) => r.warmSetup.median)}`);
    console.log(`  per-file transform   ${pick((r) => r.perFile.median, 2)}`);
    for (const name of Object.keys(runs[0].perFileByPlugin ?? {})) {
      console.log(`    ${name.padEnd(24)} ${pick((r) => r.perFileByPlugin[name].median, 2)}`);
    }
    console.log(`  watch rebuild ms     ${pick((r) => r.watchRebuild.median)}`);
    console.log(`  shape                ${JSON.stringify(runs[0].shape)}`);
    console.log(`  table                ${JSON.stringify(runs[0].table)}`);
    console.log(`  bundle               ${JSON.stringify(runs[0].bundle)}`);
  }
}

const runtime = rows("runtime.jsonl");
for (const [key, runs] of group(runtime, (row) => `${row.label} ${row.front}`)) {
  console.log(`\n## runtime ${key} (${runs.length} processes)`);
  for (const name of Object.keys(runs[0].results)) {
    if (name === "app") {
      console.log(
        `  app: mount ms ${fmt(
          runs.map((r) => r.results.app.mountMs.median),
          2,
        )}  toggle update ms ${fmt(
          runs.map((r) => r.results.app.toggleUpdateMs.median),
          2,
        )}`,
      );
      continue;
    }
    const of = (f: (row: any) => number, digits = 2) =>
      fmt(
        runs.map((r) => f(r.results[name])),
        digits,
      );
    console.log(`  ${name}`);
    console.log(`    mount µs/el     ${of((c) => c.mountUsPerElement.median)}`);
    for (const phase of ["same", "changed"]) {
      console.log(
        `    ${phase.padEnd(7)} µs/el     ${of((c) => c[phase].usPerElement.median)}  stringify/el ${of((c) => c[phase].stringifyPerElement)} chars/el ${of((c) => c[phase].stringifyCharsPerElement, 0)} heapKB ${of((c) => c[phase].heapDeltaKB, 0)} gc/1000 ${of((c) => c[phase].gcEventsPer1000)}`,
      );
    }
  }
}
