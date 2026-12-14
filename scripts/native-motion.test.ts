import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { expect, test } from "vite-plus/test";
import { compareMotion, differences, summarize } from "./native-motion";

const frame = {
  kind: "frames",
  source: "native",
  intervals: 60,
  lateIntervals: 1,
  expectedIntervalMs: 16.67,
  meanIntervalMs: 17,
  maxIntervalMs: 32,
};
const windows = [frame, frame, frame];
const runs = [windows, windows, windows];

test("requires three comparable runs with actual native display callbacks", () => {
  expect(summarize(runs).samples[0]).toEqual({ meanMs: 17, lateRatio: 1 / 60, worstMs: 32 });
  expect(() => summarize([])).toThrow(/three/);
  expect(() => summarize([windows, windows, []])).toThrow(/Insufficient/);
  for (const invalid of [
    { source: "js" },
    { intervals: 0 },
    { lateIntervals: 61 },
    { maxIntervalMs: NaN },
    { expectedIntervalMs: 8.33 },
  ])
    expect(() => summarize([windows, windows, [frame, frame, { ...frame, ...invalid }]])).toThrow();
});

test("ignores system chrome while detecting one changed app pixel", () => {
  const a = new PNG({ width: 100, height: 100 }),
    b = new PNG({ width: 100, height: 100 });
  b.data[1] = 255;
  expect(differences(a, b).changed).toBe(0);
  b.data[4000] = 255;
  expect(differences(a, b).changed).toBe(1);
  expect(() => differences(a, new PNG({ width: 50, height: 50 }))).toThrow(/dimensions/);
});

test("requires all platform/mode pairs and rejects stale captures and mismatched devices", () => {
  const dir = mkdtempSync(join(tmpdir(), "motion-"));
  const base = join(dir, "before"),
    next = join(dir, "after");
  const off = new PNG({ width: 100, height: 200 }),
    on = new PNG({ width: 100, height: 200 });
  for (let y = 30; y < 36; y++) on.data.fill(255, y * 400 + 40, y * 400 + 80);
  const write = (root: string, platform: string, mode: string, device = "one", samples = runs) => {
    const path = join(root, platform, mode);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, "report.json"), JSON.stringify({ platform, mode, device, runs: samples }));
    writeFileSync(join(path, "off.png"), PNG.sync.write(off));
    writeFileSync(join(path, "on.png"), PNG.sync.write(on));
  };
  try {
    for (const root of [base, next])
      for (const platform of ["ios", "android"])
        for (const mode of ["standard", "reduced"]) write(root, platform, mode);
    const report = compareMotion(base, next);
    expect(report).toHaveLength(12);
    expect(report.some((r) => r.regression)).toBe(false);
    write(
      next,
      "ios",
      "standard",
      "one",
      runs.map((run) => run.map((f) => ({ ...f, meanIntervalMs: 20 }))),
    );
    expect(compareMotion(base, next).some((r) => r.regression && r.metric === "meanMs")).toBe(true);
    write(next, "ios", "standard", "two");
    expect(() => compareMotion(base, next)).toThrow(/Device/);
    write(next, "ios", "standard");
    const original = Buffer.from(on.data);
    on.data.fill(0);
    for (let y = 30; y < 36; y++) on.data.fill(255, y * 400 + 80, y * 400 + 120);
    write(base, "android", "reduced");
    write(next, "android", "reduced");
    expect(() => compareMotion(base, next)).toThrow(/across platforms/);
    original.copy(on.data);
    write(base, "android", "reduced");
    on.data[16000] = 255;
    write(next, "android", "reduced");
    expect(() => compareMotion(base, next)).toThrow(/changed pixels/);
    on.data.fill(0);
    write(next, "android", "reduced");
    expect(() => compareMotion(base, next)).toThrow(/switch/);
    rmSync(join(next, "android", "reduced", "report.json"));
    expect(() => compareMotion(base, next)).toThrow(/ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
